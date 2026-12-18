import { describe, expect, it } from "vitest";
import { buildRefundReport, parseRefundReportParams, reasonLabel } from "./refund-report.server.js";

const refund = (o) => ({ id: "r", orderId: "o1", orderName: "#100", reason: "DelayRefund", type: "part", amountMinor: 1000, notes: "", status: "done", lineIds: [], createdAt: new Date("2026-12-10T10:00:00Z"), refundedAt: new Date("2026-12-11T10:00:00Z"), removedAt: null, createdByName: "Sam", order: { createdAt: new Date("2026-12-01T00:00:00Z"), gateway: "paypal", totalMinor: 50000 }, ...o });
const lines = new Map([["o1", [{ orderId: "o1", lineId: "a", vendor: "Birlea", priceMinor: 30000, quantity: 1, discountMinor: 0 }, { orderId: "o1", lineId: "b", vendor: "Beehive", priceMinor: 5000, quantity: 1, discountMinor: 0 }]]]);

describe("refund report", () => {
  it("defaults to yesterday and swaps reversed dates", () => {
    expect(parseRefundReportParams(new URLSearchParams(""), "2026-12-17")).toMatchObject({ from: "2026-12-17", to: "2026-12-17", view: "data", pay: "all" });
    expect(parseRefundReportParams(new URLSearchParams("from=2026-12-10&to=2026-12-01&view=brands&pay=paid"), "x")).toMatchObject({ from: "2026-12-01", to: "2026-12-10", view: "brands", pay: "paid" });
  });
  it("names reasons", () => {
    expect(reasonLabel("DelayRefund")).toBe("Delay Refund");
    expect(reasonLabel("SomethingNewHere")).toBe("Something New Here");
  });
  it("lists refunds with every brand on the order and filters paid / unpaid", () => {
    const refunds = [refund({}), refund({ id: "r2", status: "requested", refundedAt: null, orderName: "#101" }), refund({ id: "r3", removedAt: new Date() })];
    const p = { from: "a", to: "b", view: "data", pay: "all", reason: "" };
    const all = buildRefundReport(refunds, lines, new Map(), p);
    expect(all.rows).toHaveLength(2);
    expect(all.rows[0]).toMatchObject({ orderName: "100", type: "Part", refunded: true, brand: "Birlea, Beehive", refundDate: "2026-12-11" });
    expect(buildRefundReport(refunds, lines, new Map(), { ...p, pay: "unpaid" }).rows.map((r) => r.id)).toEqual(["r2"]);
    expect(buildRefundReport(refunds, lines, new Map(), { ...p, pay: "paid" }).totals).toEqual({ amountMinor: 1000, count: 1 });
  });
  it("uses only the refund's own lines for the brand when it names them", () => {
    const out = buildRefundReport([refund({ lineIds: ["b"] })], lines, new Map(), { from: "a", to: "b", view: "data", pay: "all", reason: "" });
    expect(out.rows[0].brand).toBe("Beehive");
  });
  it("totals refunded reasons only", () => {
    const out = buildRefundReport([refund({}), refund({ id: "x", amountMinor: 500 }), refund({ id: "y", status: "requested" })], lines, new Map(), { from: "a", to: "b", view: "reasons", pay: "all", reason: "" });
    expect(out.reasons).toEqual([{ reason: "DelayRefund", label: "Delay Refund", amountMinor: 1500, count: 2 }]);
  });
  it("gives each brand its refund and a percent of its sales", () => {
    const out = buildRefundReport([refund({})], lines, new Map([["Birlea", 100000], ["Other", 5]]), { from: "a", to: "b", view: "brands", pay: "all", reason: "" });
    expect(out.brands).toEqual([{ brand: "Birlea", saleMinor: 100000, refundMinor: 1000, count: 1, percent: 1 }]);
  });
});
