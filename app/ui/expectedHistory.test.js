import { describe, expect, it } from "vitest";
import { expectedHistoryRows } from "./expectedHistory.js";

const lines = [{ id: "L1", sku: "BED-1", title: "Bed" }];
const by = { name: "Sam" };

describe("expected / delivery history", () => {
  it("lists saved dates, bookings and answers newest first, and leaves partner notes out", () => {
    const history = [
      { id: "d", at: "2026-12-03T10:00:00Z", by, scope: "delivery", values: [{ target: "L1", to: "declined" }] },
      { id: "e", at: "2026-12-01T10:00:00Z", by, scope: "expected-date", values: [{ target: "L1", to: "2027-01-11" }] },
      { id: "n", at: "2026-12-01T11:00:00Z", by, scope: "note" },
    ];
    const bookings = [
      { id: "b", action: "booked", partner: "CFS", lineId: "L1", date: "2026-12-20", vanName: "Van 1", driverName: "Al", drop: 2, amPm: "AM", actorName: "Jo", createdAt: "2026-12-02T10:00:00Z" },
      { id: "m", action: "marked", partner: "FedEx", lineId: "L1", createdAt: "2026-12-02T11:00:00Z" },
    ];
    const rows = expectedHistoryRows(history, bookings, lines).reverse();
    expect(rows.map((r) => r.status)).toEqual(["Expected Date Mail", "DeliveryBooked=CFS=Driver:Al=VAN:Van 1=Drop:2=AmPm:AM", "DeliveryDeclined"]);
    expect(rows[0]).toMatchObject({ code: "BED-1", item: "Bed", expected: "11/01/2027", delivery: "---", operator: "Sam" });
    expect(rows[1]).toMatchObject({ expected: "---", delivery: "20/12/2026", operator: "Jo" });
    expect(rows[2]).toMatchObject({ delivery: "03/12/2026", tone: "#f00" });
  });
});
