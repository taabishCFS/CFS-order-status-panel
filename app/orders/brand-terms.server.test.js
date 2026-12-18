import { describe, expect, it, vi } from "vitest";
import { listBrandTerms, saveBrandDiscounts, saveBrandStock, saveBrandTerms } from "./brand-terms.server.js";

const fakeDb = ({ vendors = [], saved = [], discounts = [] } = {}) => ({
  brandDiscount: { findMany: vi.fn(async () => discounts), upsert: vi.fn(async () => ({})), deleteMany: vi.fn(async () => ({ count: 1 })) },
  orderLine: { findMany: vi.fn(async () => vendors.map((vendor) => ({ vendor }))) },
  brandTerms: { findMany: vi.fn(async () => saved), upsert: vi.fn(async () => ({})), deleteMany: vi.fn(async () => ({ count: 1 })) },
});

describe("listBrandTerms", () => {
  it("lists every brand with its saved terms, A to Z, and null where none is set", async () => {
    const db = fakeDb({ vendors: ["Duke Beds", "Actona"], saved: [{ brand: "Actona", terms: "credit" }] });
    expect(await listBrandTerms(db, "s")).toEqual([{ brand: "Actona", terms: "credit", regular: "", prepayment: "", collection: "", stock: "free" }, { brand: "Duke Beds", terms: null, regular: "", prepayment: "", collection: "", stock: "free" }]);
    expect(db.brandTerms.findMany).toHaveBeenCalledWith({ where: { shop: "s" } });
  });
  it("keeps a saved brand that has no orders any more", async () => {
    const db = fakeDb({ vendors: [], saved: [{ brand: "Old Brand", terms: "proforma" }] });
    expect(await listBrandTerms(db, "s")).toEqual([{ brand: "Old Brand", terms: "proforma", regular: "", prepayment: "", collection: "", stock: "free" }]);
  });
});

describe("saveBrandTerms", () => {
  it("saves credit or proforma with who set it, for this shop only", async () => {
    const db = fakeDb();
    expect(await saveBrandTerms(db, "s", { brand: " Actona ", terms: "credit" }, { id: "9", name: "Sam" })).toEqual({ ok: true });
    expect(db.brandTerms.upsert).toHaveBeenCalledWith({
      where: { shop_brand: { shop: "s", brand: "Actona" } },
      create: { shop: "s", brand: "Actona", terms: "credit", updatedById: "9", updatedByName: "Sam" },
      update: { terms: "credit", updatedById: "9", updatedByName: "Sam" },
    });
  });
  it("clears the setting when terms is null", async () => {
    const db = fakeDb();
    expect(await saveBrandTerms(db, "s", { brand: "Actona", terms: null }, null)).toEqual({ ok: true });
    expect(db.brandTerms.deleteMany).toHaveBeenCalledWith({ where: { shop: "s", brand: "Actona" } });
    expect(db.brandTerms.upsert).not.toHaveBeenCalled();
  });
  it("refuses a missing brand, a long brand and an unknown term", async () => {
    const db = fakeDb();
    for (const input of [{ brand: "", terms: "credit" }, { brand: "x".repeat(201), terms: "credit" }, { brand: "A", terms: "cash" }, { brand: 5, terms: "credit" }]) {
      expect(await saveBrandTerms(db, "s", input, null)).toEqual({ ok: false, error: "bad_request" });
    }
    expect(db.brandTerms.upsert).not.toHaveBeenCalled();
  });
});

describe("brand supplier discounts", () => {
  it("lists a brand's discounts as percent text", async () => {
    const db = fakeDb({ vendors: ["Actona"], discounts: [{ brand: "Actona", regularHundredths: 1000, prepaymentHundredths: 250, collectionHundredths: 0 }] });
    expect(await listBrandTerms(db, "s")).toEqual([{ brand: "Actona", terms: null, regular: "10", prepayment: "2.5", collection: "", stock: "free" }]);
  });
  it("saves the three percentages in hundredths with who set them", async () => {
    const db = fakeDb();
    expect(await saveBrandDiscounts(db, "s", { brand: " Actona ", regular: "10", prepayment: "2.5%", collection: "" }, { name: "Sam" })).toEqual({ ok: true });
    expect(db.brandDiscount.upsert).toHaveBeenCalledWith({
      where: { shop_brand: { shop: "s", brand: "Actona" } },
      create: { shop: "s", brand: "Actona", regularHundredths: 1000, prepaymentHundredths: 250, collectionHundredths: 0, updatedByName: "Sam" },
      update: { regularHundredths: 1000, prepaymentHundredths: 250, collectionHundredths: 0, updatedByName: "Sam" },
    });
  });
  it("removes the row when all three are empty, and refuses a bad percentage or brand", async () => {
    const db = fakeDb();
    expect(await saveBrandDiscounts(db, "s", { brand: "Actona", regular: "", prepayment: "0", collection: "" }, null)).toEqual({ ok: true });
    expect(db.brandDiscount.deleteMany).toHaveBeenCalledWith({ where: { shop: "s", brand: "Actona" } });
    expect(await saveBrandDiscounts(db, "s", { brand: "Actona", regular: "51" }, null)).toEqual({ ok: false, error: "bad_percent" });
    expect(await saveBrandDiscounts(db, "s", { brand: "", regular: "5" }, null)).toEqual({ ok: false, error: "bad_request" });
    expect(db.brandDiscount.upsert).not.toHaveBeenCalled();
  });
});

describe("brand stock source", () => {
  const stockDb = () => {
    const rows = [];
    return { rows, brandStock: {
      upsert: async ({ create, update }) => { const f = rows.find((r) => r.brand === create.brand); if (f) Object.assign(f, update); else rows.push({ ...create }); },
      deleteMany: async ({ where }) => { const i = rows.findIndex((r) => r.brand === where.brand); if (i >= 0) rows.splice(i, 1); },
    } };
  };
  it("saves container or free, and null goes back to the default", async () => {
    const db = stockDb();
    expect(await saveBrandStock(db, "s", { brand: " Actona ", source: "container" }, { name: "Sam" })).toEqual({ ok: true });
    expect(db.rows).toMatchObject([{ brand: "Actona", source: "container", updatedByName: "Sam" }]);
    expect(await saveBrandStock(db, "s", { brand: "Actona", source: null }, null)).toEqual({ ok: true });
    expect(db.rows).toHaveLength(0);
    expect(await saveBrandStock(db, "s", { brand: "Actona", source: "junk" }, null)).toEqual({ ok: false, error: "bad_request" });
    expect(await saveBrandStock(db, "s", { brand: "", source: "free" }, null)).toEqual({ ok: false, error: "bad_request" });
  });
});
