import { describe, expect, it } from "vitest";
import { expandNameRows, hasNameRows } from "./stock-name-match.js";

const v = (productId, productTitle, sku, option = "Default Title") => ({ productId, productTitle, sku, option });
const ITEMS = [
  v("p1", "Gabrielle Modular Corner Charcoal Leather Sofa", "G-CORNER"),
  v("p2", "Torino Manual Recliner Sofa Grey Pewter", "T-MAN", "Manual Recliner"),
  v("p2", "Torino Manual Recliner Sofa Grey Pewter", "T-POW", "Power Recliner"),
  v("p3", "Douglas Recliner Sofa Dark Grey Fabric", "D-3"),
];
const row = (name, status) => ({ code: `name:${name}`, onHand: "", status, nextDate: "" });

describe("name rows", () => {
  it("leaves a list with codes alone", () => {
    const rows = [{ code: "A1", onHand: "3", status: "", nextDate: "" }];
    expect(hasNameRows(rows)).toBe(false);
    expect(expandNameRows(ITEMS, rows)).toBe(rows);
  });
  it("needs every word of the supplier's name in the title, and ignores MANUAL, POWER and GREY as required words", () => {
    const out = expandNameRows(ITEMS, [row("Gabrielle Charcoal Grey Manual", "IN STOCK")]);
    expect(out.map((r) => r.code)).toEqual(["G-CORNER"]);
    expect(expandNameRows(ITEMS, [row("Gabrielle Ivory", "IN STOCK")])).toEqual([]);
  });
  it("sends a POWER row to the power variant only and another row to the non-power variant", () => {
    expect(expandNameRows(ITEMS, [row("Torino POWER", "OUT OF STOCK")]).map((r) => [r.code, r.status])).toEqual([["T-POW", "OUT OF STOCK"]]);
    expect(expandNameRows(ITEMS, [row("Torino Manual", "IN STOCK")]).map((r) => r.code)).toEqual(["T-MAN"]);
  });
  it("gives every variant the row when the name does not say which mechanism and none is power-less", () => {
    const items = [v("p9", "Phoenix Corner", "P-A", "Power Left"), v("p9", "Phoenix Corner", "P-B", "Power Right")];
    expect(expandNameRows(items, [row("Phoenix Corner", "IN STOCK")]).map((r) => r.code)).toEqual(["P-A", "P-B"]);
  });
  it("uses a SKU once and skips variants without one", () => {
    const items = [v("p1", "Gabrielle Sofa", "S1"), v("p2", "Gabrielle Chair", ""), v("p3", "Gabrielle Stool", "S1")];
    expect(expandNameRows(items, [row("Gabrielle", "IN STOCK"), row("Gabrielle Sofa", "OUT OF STOCK")]).map((r) => [r.code, r.status])).toEqual([["S1", "IN STOCK"]]);
  });
});
