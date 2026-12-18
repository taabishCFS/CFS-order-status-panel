import { describe, expect, it } from "vitest";
import { buildStockReport, parseStockReportParams } from "./container-stock-report.server.js";

const s = (o) => ({ itemVendor: "F1", sku: "S", productCode: "A", productName: "Sofa", warehouseCode: "W", qty: 5, totalCbm: 1.5, costMinor: 10000, priceMinor: 20000, expectedDate: "2026-12-01", ...o });
const p = { from: "a", to: "b", view: "data", factory: "", today: "2026-12-18" };

describe("container stock report", () => {
  it("defaults to the last 30 days", () => {
    expect(parseStockReportParams(new URLSearchParams(""), "2026-12-18")).toMatchObject({ from: "2026-11-18", to: "2026-12-18", view: "data" });
  });
  it("splits in stock from on the water by expected date and totals the values", () => {
    const out = buildStockReport([s({}), s({ qty: 3, expectedDate: "2026-12-30" })], [{ itemVendor: "F1", productCode: "A", qty: 2 }], p);
    expect(out.rows).toHaveLength(1);
    expect(out.rows[0]).toMatchObject({ inStock: 5, onWater: 3, sold: 2, totalCostMinor: 80000, totalSellingMinor: 160000, soldMinor: 40000 });
  });
  it("keeps factories apart, filters by factory and totals per factory", () => {
    const stocks = [s({}), s({ itemVendor: "F2", productCode: "B", qty: 1 })];
    expect(buildStockReport(stocks, [], { ...p, factory: "F2" }).rows.map((r) => r.code)).toEqual(["B"]);
    const rep = buildStockReport(stocks, [], { ...p, view: "reports" });
    expect(rep.rows).toEqual([]);
    expect(rep.factories.map((f) => [f.factory, f.inStock])).toEqual([["F1", 5], ["F2", 1]]);
  });
});
