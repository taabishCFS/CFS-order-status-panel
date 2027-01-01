import { beforeEach, describe, expect, it, vi } from "vitest";

const preview = vi.fn();
const start = vi.fn();
vi.mock("./stock-run.server.js", () => ({ previewStock: (...a) => preview(...a), startStockRun: (...a) => start(...a) }));

const { autoApplyStock } = await import("./stock-auto.server.js");
const { detectFromData } = await import("./stock-mail-rules.js");

const SHOP = "hub.myshopify.com";
const ON = new Date("2027-01-05T00:00:00Z");

function table(rows) {
  const ok = (r, where = {}) => Object.entries(where).every(([k, v]) => {
    if (v && typeof v === "object" && !(v instanceof Date)) { if ("gte" in v) return r[k] >= v.gte; if ("not" in v) return r[k] !== v.not; return true; }
    return r[k] === v;
  });
  return {
    rows,
    findFirst: async ({ where } = {}) => rows.find((r) => ok(r, where)) ?? null,
    findMany: async ({ where, orderBy } = {}) => {
      const hit = rows.filter((r) => ok(r, where));
      if (orderBy?.receivedAt === "desc") hit.sort((a, b) => b.receivedAt - a.receivedAt);
      return hit;
    },
    update: async ({ where, data }) => Object.assign(rows.find((r) => ok(r, where)), data),
    updateMany: async ({ where, data }) => { const hit = rows.filter((r) => ok(r, where)); hit.forEach((r) => Object.assign(r, data)); return { count: hit.length }; },
  };
}
const file = (id, supplierId, at, o = {}) => ({ id, shop: SHOP, supplierId, status: "new", kind: "csv", filename: `${id}.csv`, receivedAt: new Date(at), note: null, content: Buffer.from("PartNumber,Qty\nA1,5\nA2,0\n"), ...o });
const db = (files, sup = {}, set = {}) => ({
  shopSetting: table([{ shop: SHOP, stockMailOn: true, stockMailAuto: true, stockMailAutoSince: ON, stockAutoMax: null, ...set }]),
  supplierMaster: table([{ id: "k", shop: SHOP, name: "Kaydian", vendor: "Kaydian", stockMapping: null, stockSpecial: false, ...sup }, { id: "j", shop: SHOP, name: "JB", vendor: "JB", stockMapping: { code: "PartNumber", onHand: "Qty", status: "", nextDate: "" }, stockSpecial: false }]),
  stockMailFile: table(files),
});
const good = { ok: true, on: true, stores: [{ shop: SHOP, readOnly: false, counts: { matched: 2, changed: 1 } }] };

beforeEach(() => { preview.mockReset(); start.mockReset(); preview.mockResolvedValue(good); start.mockResolvedValue({ ok: true, runs: ["r1"] }); });

describe("automatic stock updates", () => {
  it("does nothing while the switch is off", async () => {
    const d = db([file("f1", "k", "2027-01-06")], {}, { stockMailAuto: false });
    expect(await autoApplyStock(d, SHOP, { getAdmin: vi.fn() })).toMatchObject({ off: true });
    expect(start).not.toHaveBeenCalled();
  });
  it("applies a confirmed supplier's list, keeps the detected columns and marks the file used", async () => {
    const d = db([file("f1", "k", "2027-01-06")]);
    expect(await autoApplyStock(d, SHOP, { getAdmin: vi.fn() })).toMatchObject({ applied: 1, held: 0 });
    expect(start).toHaveBeenCalledOnce();
    expect(start.mock.calls[0][2]).toMatchObject({ supplierId: "k", actor: { name: "Automatic" } });
    expect(d.supplierMaster.rows[0].stockMapping).toMatchObject({ code: "PartNumber", onHand: "Qty" });
    expect(d.stockMailFile.rows[0]).toMatchObject({ status: "used", usedByName: "Automatic", note: expect.stringMatching(/Applied automatically/) });
  });
  it("never uses lists from before the switch was turned on, or guesses", async () => {
    const d = db([file("old", "k", "2027-01-01"), file("g", "j", "2027-01-06", { status: "guess" })]);
    expect(await autoApplyStock(d, SHOP, { getAdmin: vi.fn() })).toMatchObject({ applied: 0, held: 0 });
    expect(start).not.toHaveBeenCalled();
  });
  it("uses only the newest list of a supplier and sets the older one aside", async () => {
    const d = db([file("a", "k", "2027-01-06"), file("b", "k", "2027-01-07")]);
    expect(await autoApplyStock(d, SHOP, { getAdmin: vi.fn() })).toMatchObject({ applied: 1, setAside: 1 });
    expect(d.stockMailFile.rows.find((f) => f.id === "b").status).toBe("used");
    expect(d.stockMailFile.rows.find((f) => f.id === "a")).toMatchObject({ status: "ignored" });
  });
  it("holds back what a person must look at, with the reason", async () => {
    const special = db([file("f", "k", "2027-01-06")], { stockSpecial: true });
    await autoApplyStock(special, SHOP, { getAdmin: vi.fn() });
    expect(special.stockMailFile.rows[0]).toMatchObject({ status: "new", note: expect.stringMatching(/own converter/) });

    const unclear = db([file("f", "k", "2027-01-06", { content: Buffer.from("Foo,Bar\n1,2\n") })]);
    await autoApplyStock(unclear, SHOP, { getAdmin: vi.fn() });
    expect(unclear.stockMailFile.rows[0].note).toMatch(/columns are not clear/);

    preview.mockResolvedValue({ ...good, stores: [{ shop: SHOP, readOnly: false, counts: { matched: 0, changed: 0 } }] });
    const none = db([file("f", "k", "2027-01-06")]);
    await autoApplyStock(none, SHOP, { getAdmin: vi.fn() });
    expect(none.stockMailFile.rows[0].note).toMatch(/matched a Shopify variant/);

    preview.mockResolvedValue({ ...good, stores: [{ shop: SHOP, readOnly: false, counts: { matched: 900, changed: 800 } }] });
    const big = db([file("f", "k", "2027-01-06")], {}, { stockAutoMax: 500 });
    await autoApplyStock(big, SHOP, { getAdmin: vi.fn() });
    expect(big.stockMailFile.rows[0].note).toMatch(/800 variants, more than the limit of 500/);
    expect(start).not.toHaveBeenCalled();

    preview.mockResolvedValue({ ...good, on: false });
    const off = db([file("f", "k", "2027-01-06")]);
    await autoApplyStock(off, SHOP, { getAdmin: vi.fn() });
    expect(off.stockMailFile.rows[0].note).toMatch(/switched off/);
  });
});

describe("choosing columns from what they hold", () => {
  it("treats a 'Qty' column of In Stock / Low Stock as the inOutStock column and finds the date column", () => {
    const recs = [
      { PartNumber: "A", Description: "x", Qty: "Low Stock", NextStockDate: "" },
      { PartNumber: "B", Description: "y", Qty: "In Stock", NextStockDate: "12/02/2027" },
      { PartNumber: "C", Description: "z", Qty: "In Stock", NextStockDate: "2027-03-01" },
    ];
    expect(detectFromData(["PartNumber", "Description", "Qty", "NextStockDate"], recs)).toEqual({ code: "PartNumber", onHand: "", status: "Qty", nextDate: "NextStockDate" });
  });
  it("finds a NextStockDate column by its heading even when it is empty in the rows", () => {
    const recs = [{ PartNumber: "A", Qty: "In Stock", NextStockDate: "" }, { PartNumber: "B", Qty: "Low Stock", NextStockDate: "" }];
    expect(detectFromData(["PartNumber", "Qty", "NextStockDate"], recs)).toMatchObject({ status: "Qty", nextDate: "NextStockDate" });
  });
  it("keeps a numeric quantity column and gives null when there is no code", () => {
    expect(detectFromData(["SKU", "Qty"], [{ SKU: "A", Qty: "5" }, { SKU: "B", Qty: "0" }])).toMatchObject({ onHand: "Qty", status: "" });
    expect(detectFromData(["Foo", "Bar"], [{ Foo: "1", Bar: "2" }])).toBeNull();
  });
});
