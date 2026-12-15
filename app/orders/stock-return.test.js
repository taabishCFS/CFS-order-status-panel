import { describe, expect, it } from "vitest";
import { readStockReturn } from "./stock-return.rules.js";
import { recordReturnedStock } from "./stock-return.server.js";

const fake = (lines, stock = []) => {
  const s = { stock: stock.map((x) => ({ ...x })), n: 0 };
  return {
    s,
    order: { findFirst: async () => ({ name: "#1001" }) },
    orderLine: { findMany: async ({ where }) => lines.filter((l) => where.lineId.in.includes(l.lineId)) },
    freeStock: {
      findFirst: async ({ where }) => s.stock.find((r) => r.itemType === where.itemType && r.sourceLineId === where.sourceLineId) ?? null,
      findMany: async ({ where }) => s.stock.filter((r) => r.itemType === where.itemType && r.brand === where.brand),
      update: async ({ where, data }) => { const r = s.stock.find((x) => x.id === where.id); Object.assign(r, { ...data, qty: r.qty + data.qty.increment }); return r; },
      create: async ({ data }) => { s.stock.push({ id: `n${++s.n}`, ...data }); },
    },
  };
};
const L = (o = {}) => ({ lineId: "L1", vendor: "Actona", sku: "BED-1", title: "Bed", variantTitle: "4ft", quantity: 2, ...o });
const actor = { id: "u1", name: "Sam" };
const req = (o = {}) => readStockReturn({ action: "FS", lineIds: ["L1"], statusId: 45, ...o }).value;
const at = new Date("2026-12-15T10:00:00Z");

describe("readStockReturn", () => {
  it("maps the old choices and keeps SBTS-only fields for SBTS", () => {
    expect(req({ action: "DISP", warehouseCode: "W1", rma: "R", creditFoc: "FOC" })).toMatchObject({ itemType: "Display", warehouseCode: "W1", rma: "", creditFoc: "" });
    expect(req({ action: "SBTS", warehouseCode: "W1", rma: "R9", creditFoc: "Credit" })).toMatchObject({ itemType: "SBTS", warehouseCode: "", rma: "R9", creditFoc: "Credit" });
    expect(readStockReturn({ action: "BIN", lineIds: ["a"], statusId: 7 }).ok).toBe(false);
    expect(readStockReturn({ action: "FS", lineIds: [], statusId: 7 }).ok).toBe(false);
  });
});

describe("recordReturnedStock", () => {
  it("free stock: new row with the old history text, not collected for Collection/Free Stock", async () => {
    const db = fake([L()]);
    const r = await recordReturnedStock(db, { shop: "s", orderId: "o", request: req({ remarks: "boxed" }), actor, now: at });
    expect(r).toMatchObject({ ok: true, created: 1 });
    expect(db.s.stock[0]).toMatchObject({ itemType: "freeStock", brand: "Actona", productCode: "BED-1", qty: 2, sourceOrder: "#1001-2", collection: "not_collected", sourceLineId: "L1" });
    expect(db.s.stock[0].remarks).toBe("[stock-source-detail:L1] #1001-2 2026-12-15 10:00:00 UTC by Sam — boxed");
  });
  it("free stock: adds to the existing row of the same brand and code, and receives a line only once", async () => {
    const db = fake([L()], [{ id: "f1", itemType: "freeStock", brand: "Actona", productCode: "bed-1", qty: 3, sourceOrder: "#900-3", remarks: "first", sourceLineId: null }]);
    const r = await recordReturnedStock(db, { shop: "s", orderId: "o", request: req({ statusId: 7 }), actor, now: at });
    expect(r).toMatchObject({ merged: 1, created: 0 });
    expect(db.s.stock[0]).toMatchObject({ qty: 5, sourceOrder: "#900-3|#1001-2", sourceLineId: "L1" });
    expect(db.s.stock[0].remarks.startsWith("first\n[stock-source-detail:L1] #1001-2")).toBe(true);
    expect(await recordReturnedStock(db, { shop: "s", orderId: "o", request: req(), actor, now: at })).toMatchObject({ skipped: 1, merged: 0, created: 0 });
    expect(db.s.stock[0].qty).toBe(5);
  });
  it("SBTS: its own row with RMA and credit/FOC and no warehouse code; Display uses the order number", async () => {
    const db = fake([L()]);
    await recordReturnedStock(db, { shop: "s", orderId: "o", request: req({ action: "SBTS", rma: "R9", creditFoc: "Credit", statusId: 7 }), actor });
    await recordReturnedStock(db, { shop: "s", orderId: "o", request: req({ action: "DISP", statusId: 7 }), actor });
    expect(db.s.stock[0]).toMatchObject({ itemType: "SBTS", warehouseCode: null, rma: "R9", creditFoc: "Credit", sourceOrder: "#1001", qty: 2, collection: null });
    expect(db.s.stock[1]).toMatchObject({ itemType: "Display", warehouseCode: "#1001" });
  });
  it("refuses a line with no brand or code, leaving the stock alone", async () => {
    const db = fake([L({ vendor: "" })]);
    expect(await recordReturnedStock(db, { shop: "s", orderId: "o", request: req(), actor })).toMatchObject({ ok: false, error: "no_brand" });
    expect(db.s.stock).toHaveLength(0);
    expect((await recordReturnedStock(fake([L({ sku: null })]), { shop: "s", orderId: "o", request: req(), actor })).error).toBe("no_code");
  });
});
