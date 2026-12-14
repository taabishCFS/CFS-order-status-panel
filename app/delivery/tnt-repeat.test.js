import { describe, expect, it } from "vitest";
import { AUTO_NAME, markRepeatTnt } from "./tnt-repeat.server.js";

const SHOP = "s";
function makeDb({ lines, bookings = [] }) {
  const history = [];
  const has = (r, w) => Object.entries(w ?? {}).every(([k, v]) => {
    if (v && typeof v === "object" && "in" in v) return v.in.includes(r[k]);
    if (v && typeof v === "object" && "gt" in v) return r[k] > v.gt;
    if (v && typeof v === "object" && "not" in v) return r[k] !== v.not;
    return r[k] === v;
  });
  return {
    history, bookings,
    orderLine: { findMany: async ({ where }) => lines.filter((r) => has(r, where)) },
    deliveryBooking: {
      findMany: async ({ where }) => bookings.filter((r) => has(r, where)),
      upsert: async ({ where, create, update }) => {
        const hit = bookings.find((b) => b.lineId === where.shop_lineId.lineId);
        if (hit) Object.assign(hit, update); else bookings.push({ ...create });
      },
    },
    deliveryHistory: { create: async ({ data }) => { history.push(data); } },
  };
}
const L = (orderId, n, sku, extra = {}) => ({ shop: SHOP, orderId, lineId: `L${n}`, sku, quantity: 1, ...extra });

describe("markRepeatTnt", () => {
  it("marks a new line FedEx when its product code was marked FedEx on another order", async () => {
    const db = makeDb({ lines: [L("o1", 1, "A"), L("o2", 2, "A"), L("o2", 3, "B")], bookings: [{ shop: SHOP, orderId: "o1", lineId: "L1", partner: "FedEx" }] });
    expect(await markRepeatTnt(db, { shop: SHOP, orderId: "o2" })).toBe(1);
    expect(db.bookings.find((b) => b.lineId === "L2")).toMatchObject({ partner: "FedEx", date: null, bookedByName: AUTO_NAME });
    expect(db.bookings.some((b) => b.lineId === "L3")).toBe(false);
    expect(db.history).toEqual([{ shop: SHOP, orderId: "o2", lineId: "L2", action: "marked", partner: "FedEx", actorName: AUTO_NAME }]);
  });
  it("ignores codes that went by another carrier or our own vans, and lines with no code", async () => {
    const db = makeDb({
      lines: [L("o1", 1, "A"), L("o1", 2, "B"), L("o2", 3, "A"), L("o2", 4, "B"), L("o2", 5, "")],
      bookings: [{ shop: SHOP, orderId: "o1", lineId: "L1", partner: "Pallet" }, { shop: SHOP, orderId: "o1", lineId: "L2", partner: "CFS" }],
    });
    expect(await markRepeatTnt(db, { shop: SHOP, orderId: "o2" })).toBe(0);
    expect(db.history).toEqual([]);
  });
  it("leaves a line that already has a booking alone, and skips cancelled (quantity 0) lines", async () => {
    const db = makeDb({
      lines: [L("o1", 1, "A"), L("o2", 2, "A"), L("o2", 3, "A", { quantity: 0 })],
      bookings: [{ shop: SHOP, orderId: "o1", lineId: "L1", partner: "FedEx" }, { shop: SHOP, orderId: "o2", lineId: "L2", partner: "CFS", date: "2026-12-10", bookedByName: "Sam" }],
    });
    expect(await markRepeatTnt(db, { shop: SHOP, orderId: "o2" })).toBe(0);
    expect(db.bookings.find((b) => b.lineId === "L2")).toMatchObject({ partner: "CFS", bookedByName: "Sam" });
  });
  it("does not count its own order, and a second run changes nothing more", async () => {
    const db = makeDb({ lines: [L("o2", 2, "A")], bookings: [{ shop: SHOP, orderId: "o2", lineId: "L2", partner: "FedEx" }] });
    expect(await markRepeatTnt(db, { shop: SHOP, orderId: "o2" })).toBe(0);
    const db2 = makeDb({ lines: [L("o1", 1, "A"), L("o2", 2, "A")], bookings: [{ shop: SHOP, orderId: "o1", lineId: "L1", partner: "FedEx" }] });
    expect(await markRepeatTnt(db2, { shop: SHOP, orderId: "o2" })).toBe(1);
    expect(await markRepeatTnt(db2, { shop: SHOP, orderId: "o2" })).toBe(0);
    expect(db2.history).toHaveLength(1);
  });
});
