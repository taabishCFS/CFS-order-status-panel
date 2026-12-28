import { describe, expect, it } from "vitest";
import { STORE_PAYMENT_STARTING, isStoreOrder, loadStorePayments, readStorePayments, saveStorePayments } from "./store-payments.server.js";
import { storeOrderWhere } from "./list-rules.js";

const fakeDb = () => {
  const rows = [];
  return { shopSetting: { findFirst: async () => rows[0] ?? null, upsert: async ({ create, update }) => { if (rows[0]) Object.assign(rows[0], update); else rows.push({ ...create }); } } };
};

describe("shop payment names", () => {
  it("starts with the starting names and uses saved ones once there are some", () => {
    expect(readStorePayments(null)).toEqual(STORE_PAYMENT_STARTING);
    expect(readStorePayments([" Card Reader ", "Card Reader", ""])).toEqual(["Card Reader"]);
  });
  it("recognises a store order by payment name (ignoring capitals, spaces, underscores) or by the till", () => {
    expect(isStoreOrder({ gateway: "pay_by_cash_store" })).toBe(true);
    expect(isStoreOrder({ gateway: "Cash" })).toBe(true);
    expect(isStoreOrder({ gateway: "shopify_payments" })).toBe(false);
    expect(isStoreOrder({ gateway: "shopify_payments", sourceName: "pos" })).toBe(true);
    expect(isStoreOrder({ gateway: "Card Reader" }, ["card reader"])).toBe(true);
    expect(isStoreOrder({ gateway: "Cash" }, ["card reader"])).toBe(false);
    expect(isStoreOrder({ gateway: null }, ["card reader"])).toBe(false);
  });
  it("saves the names, and an empty list means only the till counts", async () => {
    const db = fakeDb();
    await saveStorePayments(db, "s", ["Card Reader", "Cash Drawer"], { id: "1", name: "Sam" });
    expect(await loadStorePayments(db, "s")).toEqual(["Card Reader", "Cash Drawer"]);
    await saveStorePayments(db, "s", [], null);
    const names = await loadStorePayments(db, "s");
    expect(isStoreOrder({ gateway: "cash" }, names)).toBe(false);
    expect(isStoreOrder({ gateway: "x", sourceName: "pos" }, names)).toBe(true);
    expect((await saveStorePayments(db, "s", "nope")).ok).toBe(false);
  });
  it("filters the order list on the saved names", () => {
    const w = storeOrderWhere(["Card Reader"]);
    expect(JSON.stringify(w)).toContain("Card Reader");
    expect(JSON.stringify(w)).not.toContain("PayByCashStore");
  });
});
