import { describe, expect, it, vi } from "vitest";
import { addBrand, listBrandEmails, readBrandEmail, readNewBrand, removeBrand, setBrandEmail, setDefaultBrand } from "./brand-emails.server.js";

vi.mock("./seed/index.server", () => ({ ensureSeeded: async () => {} }));

describe("brand emails", () => {
  it("lists the brands in the usual order", async () => {
    const db = { emailSite: { findMany: async () => [{ code: "UD", name: "Urbandeco" }, { code: "CFS", name: "Choice", isDefault: true }, { code: "TFS", name: "The Furnshop" }] } };
    expect((await listBrandEmails(db, "s")).map((r) => r.code)).toEqual(["CFS", "TFS", "UD"]);
  });
  it("reads a brand, a field and a valid address, and refuses an empty or bad one", () => {
    expect(readBrandEmail({ code: "CFS", field: "deliveriesEmail", address: " d@x.com " }).value).toEqual({ code: "CFS", field: "deliveriesEmail", address: "d@x.com" });
    expect(readBrandEmail({ code: "CFS", field: "deliveriesEmail", address: "" }).error).toBe("bad_request");
    expect(readBrandEmail({ code: "CFS", field: "deliveriesEmail", address: "nope" }).error).toBe("bad_request");
    expect(readBrandEmail({ code: "CFS", field: "logoUrl", address: "d@x.com" }).error).toBe("bad_request");
  });
  it("reads the phone, sender names and logo with their own rules", () => {
    expect(readBrandEmail({ code: "UD", field: "phone", address: "0116 296 4432" }).value.address).toBe("0116 296 4432");
    expect(readBrandEmail({ code: "UD", field: "phone", address: "call me" }).error).toBe("bad_request");
    expect(readBrandEmail({ code: "UD", field: "fromName", address: "Customer Service Urban Deco UK" }).value.field).toBe("fromName");
    expect(readBrandEmail({ code: "UD", field: "fromName", address: "A <b@x.com>" }).error).toBe("bad_request");
    expect(readBrandEmail({ code: "UD", field: "deliveriesFromName", address: "" }).error).toBe("bad_request");
    expect(readBrandEmail({ code: "UD", field: "logoUrl", address: "https://cdn.example.com/ud.png" }).value.address).toBe("https://cdn.example.com/ud.png");
    expect(readBrandEmail({ code: "UD", field: "logoUrl", address: "http://x.com/a.png" }).error).toBe("bad_request");
    expect(readBrandEmail({ code: "UD", field: "logoUrl", address: "javascript:alert(1)" }).error).toBe("bad_request");
  });
  it("saves one field and refuses an unknown brand", async () => {
    const updateMany = vi.fn(async ({ where }) => ({ count: where.code === "CFS" ? 1 : 0 }));
    const db = { emailSite: { updateMany } };
    expect(await setBrandEmail(db, "s", { code: "CFS", field: "accountsEmail", address: "a@x.com" })).toEqual({ ok: true, address: "a@x.com" });
    expect(updateMany).toHaveBeenCalledWith({ where: { shop: "s", code: "CFS" }, data: { accountsEmail: "a@x.com" } });
    expect((await setBrandEmail(db, "s", { code: "NOPE", field: "accountsEmail", address: "a@x.com" })).ok).toBe(false);
  });
});

describe("adding and removing sites", () => {
  const rows = () => [
    { shop: "s", code: "CFS", name: "Choice", isDefault: true, url: "https://www.cfs.test/", serviceEmail: "cs@cfs.test", deliveriesEmail: "d@cfs.test", accountsEmail: "a@cfs.test", phone: "01", fromName: "CS", deliveriesFromName: "D", logoUrl: "x" },
    { shop: "s", code: "UD", name: "Urbandeco", isDefault: false },
  ];
  const fake = (list = rows()) => ({
    list,
    emailSite: {
      findMany: async () => list.map((r) => ({ ...r })),
      findFirst: async ({ where }) => list.find((r) => (where.code ? r.code === where.code : where.isDefault ? r.isDefault : true)) ?? null,
      findUnique: async () => null,
      create: async ({ data }) => { list.push(data); return data; },
      deleteMany: async ({ where }) => { const i = list.findIndex((r) => r.code === where.code); if (i >= 0) list.splice(i, 1); },
      updateMany: async ({ where, data }) => { let n = 0; for (const r of list) if (!where.code || r.code === where.code) { Object.assign(r, data); n += 1; } return { count: n }; },
    },
    order: { count: async () => 3 },
  });
  it("reads a new site's code and name", () => {
    expect(readNewBrand({ code: " MM ", name: " Mirrored " }).value).toEqual({ code: "MM", name: "Mirrored" });
    expect(readNewBrand({ code: "a", name: "x" }).error).toBe("bad_request");
    expect(readNewBrand({ code: "MM", name: "" }).error).toBe("bad_request");
  });
  it("adds a site as a copy of the default one with its own sender names, and refuses a repeated code", async () => {
    const db = fake();
    expect(await addBrand(db, "s", { code: "NEW", name: "New Shop" })).toEqual({ ok: true });
    expect(db.list.find((r) => r.code === "NEW")).toMatchObject({ serviceEmail: "cs@cfs.test", fromName: "Customer Service New Shop", deliveriesFromName: "Deliveries New Shop", isDefault: false });
    expect((await addBrand(db, "s", { code: "new", name: "Again" })).error).toBe("exists");
  });
  it("removes a site, saying how many orders carry it, but never the default one", async () => {
    const db = fake();
    expect(await removeBrand(db, "s", "UD")).toEqual({ ok: true, orders: 3 });
    expect(db.list.map((r) => r.code)).toEqual(["CFS"]);
    expect((await removeBrand(db, "s", "CFS")).error).toBe("is_default");
    expect((await removeBrand(db, "s", "NOPE")).error).toBe("not_found");
  });
  it("makes another site the default, then the old default can be removed", async () => {
    const db = fake();
    expect(await setDefaultBrand(db, "s", "UD")).toEqual({ ok: true });
    expect(db.list.map((r) => [r.code, r.isDefault])).toEqual([["CFS", false], ["UD", true]]);
    expect((await removeBrand(db, "s", "CFS")).ok).toBe(true);
  });
});
