import { describe, expect, it } from "vitest";
import { owing, parseOutstandingParams, summarise } from "./supplier-outstanding.server.js";

const row = (o) => ({ lineId: "l", brand: "Birlea", statusId: 3, finalMinor: 1000, ...o });

describe("supplier outstanding", () => {
  it("defaults to yesterday and keeps only known filters", () => {
    expect(parseOutstandingParams(new URLSearchParams("status=999&view=zzz"), "2026-12-17")).toEqual({ from: "2026-12-17", to: "2026-12-17", view: "data", status: null, brand: "" });
    expect(parseOutstandingParams(new URLSearchParams("from=2026-12-10&to=2026-12-01&status=3&view=reports&brand=Birlea"), "x")).toMatchObject({ from: "2026-12-01", to: "2026-12-10", status: 3, view: "reports", brand: "Birlea" });
  });
  it("leaves Stocked, Completed and Delivered out for pro-forma brands only", () => {
    expect(owing("proforma", 4)).toBe(false);
    expect(owing("credit", 4)).toBe(true);
    expect(owing(undefined, 6)).toBe(true);
    expect(owing("proforma", 3)).toBe(true);
    expect(owing("credit", 7)).toBe(false);
  });
  it("counts only lines with a cost and a brand, and totals by status and brand", () => {
    const rows = [row({}), row({ lineId: "b", statusId: 4, finalMinor: 500 }), row({ lineId: "c", finalMinor: 0 }), row({ lineId: "d", finalMinor: null }), row({ lineId: "e", brand: "" }), row({ lineId: "f", brand: "Beehive", finalMinor: 250 })];
    const out = summarise(rows, { view: "reports", status: null, brand: "" });
    expect(out.byBrand).toEqual([{ brand: "Beehive", amountMinor: 250 }, { brand: "Birlea", amountMinor: 1500 }]);
    expect(out.byStatus.map((s) => s.amountMinor).sort()).toEqual([500, 1250].sort());
    expect(out.totalMinor).toBe(1750);
    expect(out.rows).toEqual([]);
  });
  it("drills into one status or brand in the data view", () => {
    const rows = [row({}), row({ lineId: "b", statusId: 4 }), row({ lineId: "f", brand: "Beehive" })];
    expect(summarise(rows, { view: "data", status: 4, brand: "" }).rows.map((r) => r.lineId)).toEqual(["b"]);
    expect(summarise(rows, { view: "data", status: null, brand: "Beehive" }).count).toBe(1);
  });
});
