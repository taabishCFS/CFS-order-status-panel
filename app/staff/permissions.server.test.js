import { describe, expect, it } from "vitest";
import { PERMISSION_KEYS, SUPER_ADMIN, can, isRestricted, listStaff, permissionsFor, recordStaff, refusal, setStaffPermissions } from "./permissions.server.js";

// A small in-memory stand-in for the StaffMember table.
function memoryDb(rows = []) {
  const state = { rows: rows.map((r) => ({ lastSeenAt: new Date("2026-11-20T10:00:00Z"), ...r })) };
  const matchKeys = (r, where) => (where.OR ? where.OR.some((w) => matchKeys(r, w)) : !where.keys?.has || (r.keys ?? []).includes(where.keys.has));
  return {
    state,
    staffMember: {
      count: async ({ where }) => state.rows.filter((r) => r.shop === where.shop && matchKeys(r, where)).length,
      findFirst: async ({ where }) =>
        state.rows.find((r) => r.shop === where.shop && (where.staffId !== undefined ? r.staffId === where.staffId : where.email !== undefined ? r.email === where.email : where.aliases ? (r.aliases ?? []).includes(where.aliases.has) : false)) ?? null,
      create: async ({ data }) => { const row = { keys: [], aliases: [], ...data }; state.rows.push(row); return row; },
      delete: async ({ where }) => { state.rows.splice(state.rows.findIndex((r) => r.shop === where.shop_staffId.shop && r.staffId === where.shop_staffId.staffId), 1); },
      findMany: async ({ where }) => state.rows.filter((r) => r.shop === where.shop),
      upsert: async ({ where, create, update }) => {
        const found = state.rows.find((r) => r.shop === where.shop_staffId.shop && r.staffId === where.shop_staffId.staffId);
        if (found) return Object.assign(found, update);
        const row = { keys: [], ...create };
        state.rows.push(row);
        return row;
      },
      update: async ({ where, data }) => Object.assign(state.rows.find((r) => r.shop === where.shop_staffId.shop && r.staffId === where.shop_staffId.staffId), data),
    },
  };
}
const sam = { id: "1", name: "Sam" };
const kim = { id: "2", name: "Kim" };
const row = (staff, keys = []) => ({ shop: "s", staffId: staff.id, name: staff.name, keys });

describe("before anyone is a manager", () => {
  it("nobody is restricted: every verified staff member may do everything, and an unverified caller nothing", async () => {
    const db = memoryDb([row(sam), row(kim)]);
    expect(await isRestricted(db, "s")).toBe(false);
    expect(await permissionsFor(db, "s", kim)).toEqual({ restricted: false, keys: PERMISSION_KEYS, canManage: true });
    expect(await permissionsFor(db, "s", null)).toEqual({ restricted: false, keys: [], canManage: false });
    expect(await can(db, "s", kim, "refunds")).toBe(true);
  });
});

describe("once someone manages permissions", () => {
  const configured = () => memoryDb([row(sam, ["manage_permissions", "refunds"]), row(kim, ["delivery_notes"])]);
  it("each person has only the ticked actions", async () => {
    const db = configured();
    expect(await isRestricted(db, "s")).toBe(true);
    expect(await permissionsFor(db, "s", sam)).toEqual({ restricted: true, keys: ["manage_permissions", "refunds"], canManage: true });
    expect(await can(db, "s", kim, "delivery_notes")).toBe(true);
    expect(await can(db, "s", kim, "refunds")).toBe(false);
    expect(await can(db, "s", { id: "99", name: "New" }, "refunds")).toBe(false);
  });
  it("ignores keys it does not know", async () => {
    const db = memoryDb([row(sam, ["manage_permissions", "made_up"])]);
    expect((await permissionsFor(db, "s", sam)).keys).toEqual(["manage_permissions"]);
  });
  it("only a manager can change permissions", async () => {
    const db = configured();
    expect(await setStaffPermissions(db, "s", kim, "1", [])).toEqual({ ok: false, error: "forbidden" });
    expect(await setStaffPermissions(db, "s", sam, "2", ["refunds", "refunds", "delivery_charges"])).toEqual({ ok: true });
    expect(db.state.rows[1].keys).toEqual(["refunds", "delivery_charges"]);
    expect(db.state.rows[1].updatedBy).toBe("Sam");
  });
  it("refuses unknown keys, bad input and unknown staff", async () => {
    const db = configured();
    expect(await setStaffPermissions(db, "s", sam, "2", ["nope"])).toEqual({ ok: false, error: "bad_request" });
    expect(await setStaffPermissions(db, "s", sam, "2", "refunds")).toEqual({ ok: false, error: "bad_request" });
    expect(await setStaffPermissions(db, "s", sam, "", [])).toEqual({ ok: false, error: "bad_request" });
    expect(await setStaffPermissions(db, "s", sam, "77", [])).toEqual({ ok: false, error: "not_found" });
  });
  it("never leaves nobody able to manage", async () => {
    const db = configured();
    expect(await setStaffPermissions(db, "s", sam, "1", ["refunds"])).toEqual({ ok: false, error: "last_manager" });
    expect(await setStaffPermissions(db, "s", sam, "2", ["manage_permissions"])).toEqual({ ok: true });
    expect(await setStaffPermissions(db, "s", sam, "1", ["refunds"])).toEqual({ ok: true });
  });
});

describe("the first manager", () => {
  it("while nobody is restricted anyone can name a manager, and the rules then switch on", async () => {
    const db = memoryDb([row(sam), row(kim)]);
    expect(await setStaffPermissions(db, "s", kim, "1", ["manage_permissions", "refunds", "delivery_charges", "delivery_notes"])).toEqual({ ok: true });
    expect(await isRestricted(db, "s")).toBe(true);
    expect(await can(db, "s", kim, "refunds")).toBe(false);
    expect(await can(db, "s", sam, "refunds")).toBe(true);
  });
});

describe("recordStaff and listStaff", () => {
  it("adds a new person with no permissions, refreshes a known one's name, and skips an unnamed caller", async () => {
    const db = memoryDb();
    await recordStaff(db, "s", sam);
    await recordStaff(db, "s", { id: "1", name: "Samuel" });
    expect(db.state.rows).toHaveLength(1);
    expect(db.state.rows[0]).toMatchObject({ staffId: "1", name: "Samuel", keys: [] });
    expect(await recordStaff(db, "s", null)).toBeNull();
    expect(await recordStaff(db, "s", { id: "3", name: "" })).toBeNull();
  });
  it("keeps one row for a person who signs in from two stores (same email, different ids)", async () => {
    const db = memoryDb();
    await recordStaff(db, "s", { id: "10", name: "Taabish", email: "t@x.com" });
    await recordStaff(db, "s", { id: "99", name: "Taabish", email: "t@x.com" });
    expect(db.state.rows).toHaveLength(1);
    expect(db.state.rows[0]).toMatchObject({ staffId: "10", aliases: ["99"], email: "t@x.com" });
    await db.staffMember.update({ where: { shop_staffId: { shop: "s", staffId: "10" } }, data: { keys: [SUPER_ADMIN] } });
    expect((await permissionsFor(db, "s", { id: "99", name: "Taabish" })).keys).toEqual(PERMISSION_KEYS);
  });
  it("joins two existing rows of one person, keeping the permissions", async () => {
    const db = memoryDb([{ ...row({ id: "10", name: "T" }, [SUPER_ADMIN]), email: "t@x.com" }, row({ id: "99", name: "T" }, [])]);
    await recordStaff(db, "s", { id: "99", name: "T", email: "t@x.com" });
    expect(db.state.rows).toHaveLength(1);
    expect(db.state.rows[0]).toMatchObject({ staffId: "10", aliases: ["99"], keys: [SUPER_ADMIN] });
  });
  it("lists people with their permissions and last seen time", async () => {
    const db = memoryDb([row(sam, ["refunds", "junk"])]);
    expect(await listStaff(db, "s")).toEqual([{ staffId: "1", name: "Sam", keys: ["refunds"], lastSeenAt: "2026-11-20T10:00:00.000Z" }]);
  });
});

describe("refusal", () => {
  it("answers null when allowed and a plain message naming the permission when not", async () => {
    const db = memoryDb([row(sam, ["manage_permissions", "stock"]), row(kim, [])]);
    expect(await refusal(db, "s", sam, "stock")).toBeNull();
    expect(await refusal(db, "s", kim, "damage_items")).toEqual({ error: "no_permission", message: 'You do not have the "Add and delete damage photos" permission. Ask a manager.' });
    expect(await refusal(memoryDb([row(kim)]), "s", kim, "credit_notes")).toBeNull();
  });
});

describe("super admin", () => {
  it("grants every permission, can manage, and switches the rules on", async () => {
    const db = memoryDb([row(sam, [SUPER_ADMIN]), row(kim, ["refunds"])]);
    expect(await isRestricted(db, "s")).toBe(true);
    expect(await permissionsFor(db, "s", sam)).toEqual({ restricted: true, keys: [...PERMISSION_KEYS], canManage: true, superAdmin: true });
    expect(await can(db, "s", sam, "pay_suppliers")).toBe(true);
    expect(await can(db, "s", kim, "pay_suppliers")).toBe(false);
  });
  it("can be given and listed, and counts as a manager for the last-manager rule", async () => {
    const db = memoryDb([row(sam, [SUPER_ADMIN]), row(kim, [])]);
    expect(await setStaffPermissions(db, "s", sam, "2", [SUPER_ADMIN])).toEqual({ ok: true });
    expect((await listStaff(db, "s")).find((p) => p.staffId === "2").keys).toEqual([SUPER_ADMIN]);
    expect(await setStaffPermissions(db, "s", sam, "2", [])).toEqual({ ok: true });
    expect(await setStaffPermissions(db, "s", sam, "1", ["refunds"])).toEqual({ ok: false, error: "last_manager" });
  });
});
