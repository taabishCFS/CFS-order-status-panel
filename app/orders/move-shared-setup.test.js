import { describe, expect, it } from "vitest";
import { moveSharedSetup } from "./shared-config.server.js";

const OLD = "old.myshopify.com";
const NEW = "new.myshopify.com";
const table = (rows) => ({
  rows,
  findMany: async ({ where }) => rows.filter((r) => r.shop === where.shop),
  updateMany: async ({ where, data }) => {
    const hit = rows.filter((r) => Object.entries(where).every(([k, v]) => r[k] === v));
    hit.forEach((r) => Object.assign(r, data));
    return { count: hit.length };
  },
});

describe("moveSharedSetup", () => {
  it("moves rows that do not clash and keeps the new hub's own row when the key already exists", async () => {
    const base = {
      supplierContact: table([{ shop: OLD, brand: "Birlea", email: "a@b" }, { shop: OLD, brand: "Beehive", email: "c@d" }, { shop: NEW, brand: "Birlea", email: "x@y" }]),
      freeStock: table([{ shop: OLD, id: 1 }, { shop: OLD, id: 2 }]),
      shopSetting: table([{ shop: OLD, dollarRate: 1.4 }]),
      area: table([{ shop: OLD, name: "North", seq: 1 }, { shop: OLD, name: "South", seq: 2 }, { shop: NEW, name: "Other", seq: 2 }]),
    };
    const out = await moveSharedSetup(base, OLD, NEW);
    expect(base.supplierContact.rows.map((r) => [r.shop, r.brand, r.email])).toEqual([[OLD, "Birlea", "a@b"], [NEW, "Beehive", "c@d"], [NEW, "Birlea", "x@y"]]);
    expect(base.freeStock.rows.every((r) => r.shop === NEW)).toBe(true);
    expect(base.shopSetting.rows[0].shop).toBe(NEW);
    expect(base.area.rows.map((r) => [r.name, r.shop])).toEqual([["North", NEW], ["South", OLD], ["Other", NEW]]);
    expect(out).toEqual({ moved: 1 + 2 + 1 + 1, kept: 2 });
  });
  it("does nothing without two different shops", async () => {
    expect(await moveSharedSetup({}, null, NEW)).toEqual({ moved: 0, kept: 0 });
    expect(await moveSharedSetup({}, NEW, NEW)).toEqual({ moved: 0, kept: 0 });
  });
});

describe("moveSharedSetup and the supplier master", () => {
  it("moves the supplier master and its date history, keeping a supplier the new hub already has", async () => {
    const base = {
      supplierMaster: table([{ shop: OLD, name: "Birlea", legacyBrandId: 1 }, { shop: OLD, name: "Actona", legacyBrandId: 2 }, { shop: NEW, name: "Birlea", legacyBrandId: 1 }]),
      supplierDateLog: table([{ shop: OLD, masterId: "a" }]),
    };
    const out = await moveSharedSetup(base, OLD, NEW);
    expect(base.supplierMaster.rows.map((r) => [r.name, r.shop])).toEqual([["Birlea", OLD], ["Actona", NEW], ["Birlea", NEW]]);
    expect(base.supplierDateLog.rows[0].shop).toBe(NEW);
    expect(out).toEqual({ moved: 2, kept: 1 });
  });
});
