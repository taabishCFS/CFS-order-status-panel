import { describe, expect, it } from "vitest";
import { VISIT_MS, deviceOf, ipOf, listLogins, parseLoginParams, recordLogin } from "./login-activity.server.js";

const req = (headers) => ({ headers: new Headers(headers) });
const staff = { id: "u1", name: "Sam" };
const memory = () => {
  const rows = [];
  return {
    rows,
    staffLogin: {
      findFirst: async ({ where }) => rows.filter((r) => r.shop === where.shop && r.staffId === where.staffId).sort((a, b) => b.lastSeenAt - a.lastSeenAt)[0] ?? null,
      update: async ({ where, data }) => { Object.assign(rows.find((r) => r.id === where.id), data); },
      create: async ({ data }) => { rows.push({ id: `l${rows.length}`, ...data }); },
    },
  };
};

describe("login activity", () => {
  it("reads the caller's IP and device", () => {
    expect(ipOf(req({ "x-forwarded-for": "1.2.3.4, 10.0.0.1" }))).toBe("1.2.3.4");
    expect(ipOf(req({}))).toBeNull();
    expect(deviceOf(req({ "user-agent": "Mozilla/5.0 (Windows NT 10.0) AppleWebKit Chrome/120 Safari/537" }))).toBe("Chrome on Windows");
    expect(deviceOf(req({ "user-agent": "Mozilla/5.0 (Windows NT 10.0) Chrome/120 Edg/120" }))).toBe("Edge on Windows");
  });
  it("keeps one row for a visit and starts a new one after 30 minutes", async () => {
    const db = memory();
    const t0 = new Date("2026-12-18T09:00:00Z");
    const request = req({ "x-forwarded-for": "1.2.3.4" });
    await recordLogin(db, { shop: "hub", store: "ud", staff, request, now: t0 });
    await recordLogin(db, { shop: "hub", store: "ud", staff, request, now: new Date(t0.getTime() + 10 * 60000) });
    expect(db.rows).toHaveLength(1);
    expect(db.rows[0]).toMatchObject({ ip: "1.2.3.4", store: "ud", staffName: "Sam" });
    expect(db.rows[0].lastSeenAt.getTime()).toBe(t0.getTime() + 10 * 60000);
    await recordLogin(db, { shop: "hub", store: "ud", staff, request, now: new Date(t0.getTime() + 10 * 60000 + VISIT_MS + 1) });
    expect(db.rows).toHaveLength(2);
  });
  it("ignores an unverified caller and never throws", async () => {
    const db = memory();
    await recordLogin(db, { shop: "hub", store: "ud", staff: null, request: req({}) });
    await recordLogin({ staffLogin: { findFirst: async () => { throw new Error("down"); } } }, { shop: "hub", store: "ud", staff, request: req({}) });
    expect(db.rows).toHaveLength(0);
  });
  it("reads list parameters and swaps a reversed date range", () => {
    expect(parseLoginParams(new URLSearchParams("from=2026-12-10&to=2026-12-01&ps=50&page=3&user=u1&keyword=%20ab%20"))).toEqual({ user: "u1", keyword: "ab", from: "2026-12-01", to: "2026-12-10", page: 3, ps: 50, all: false });
    expect(parseLoginParams(new URLSearchParams("from=bad&ps=7&page=-1"))).toMatchObject({ from: "", ps: 20, page: 1 });
  });
  it("lists newest first with the people for the filter", async () => {
    const rows = [
      { id: "a", staffId: "u1", staffName: "Sam", store: "ud", ip: "1.1.1.1", device: null, loggedInAt: new Date("2026-12-17T10:00:00Z"), lastSeenAt: new Date("2026-12-17T10:20:00Z") },
      { id: "b", staffId: "u2", staffName: "Ann", store: "ud", ip: null, device: "Chrome on Mac", loggedInAt: new Date("2026-12-18T10:00:00Z"), lastSeenAt: new Date("2026-12-18T10:05:00Z") },
    ];
    const db = { staffLogin: { count: async () => rows.length, groupBy: async () => [{ staffId: "u2", staffName: "Ann" }, { staffId: "u1", staffName: "Sam" }], findMany: async () => [...rows].reverse() } };
    const out = await listLogins(db, "hub", parseLoginParams(new URLSearchParams("")));
    expect(out.total).toBe(2);
    expect(out.rows.map((r) => r.id)).toEqual(["b", "a"]);
    expect(out.rows[1]).toMatchObject({ name: "Sam", ip: "1.1.1.1", device: "" });
    expect(out.users).toEqual([{ staffId: "u2", name: "Ann" }, { staffId: "u1", name: "Sam" }]);
  });
});
