import { describe, expect, it } from "vitest";
import { ORDER_MODELS, scopedDb, widen } from "./scoped-db.server.js";

const A = "hub.myshopify.com";
const B = "ud.myshopify.com";

describe("widen", () => {
  it("turns this store's shop filter into all stores, at any depth, and leaves other values alone", () => {
    const args = { where: { shop: A, status: 1, AND: [{ shop: A }, { order: { shop: A } }, { shop: "other.myshopify.com" }] }, orderBy: { id: "asc" } };
    expect(widen(args, A, [A, B])).toEqual({ where: { shop: { in: [A, B] }, status: 1, AND: [{ shop: { in: [A, B] } }, { order: { shop: { in: [A, B] } } }, { shop: "other.myshopify.com" }] }, orderBy: { id: "asc" } });
  });
  it("leaves a call without a filter as it is", () => {
    expect(widen({ select: { id: true } }, A, [A, B])).toEqual({ select: { id: true } });
    expect(widen(undefined, A, [A, B])).toBeUndefined();
  });
});

describe("scopedDb", () => {
  const seen = [];
  const model = (name) => ({ findMany: async (a) => { seen.push([name, "findMany", a]); return []; }, create: async (a) => { seen.push([name, "create", a]); } });
  const base = (linked) => ({
    store: { findFirst: async ({ where }) => (linked.includes(where.shop) ? { shop: where.shop } : null), findMany: async () => linked.filter((s) => s !== A).map((shop) => ({ shop })) },
    order: { ...model("order"), groupBy: async () => linked.filter((s) => s !== A).map((shop) => ({ shop, _count: { _all: 1 } })) },
    orderLine: model("orderLine"),
    brandTerms: model("brandTerms"),
    $transaction: async (f) => f(),
  });
  it("returns the client itself for a store that sees only its own orders", async () => {
    const db = base([]);
    expect(await scopedDb(db, A)).toBe(db);
  });
  it("widens reads of order models, not writes, and not one-store settings", async () => {
    seen.length = 0;
    const db = await scopedDb(base([A, B]), A);
    await db.orderLine.findMany({ where: { shop: A, quantity: 1 } });
    await db.orderLine.create({ data: { shop: A } });
    await db.brandTerms.findMany({ where: { shop: A } });
    expect(seen).toEqual([
      ["orderLine", "findMany", { where: { shop: { in: [A, B] }, quantity: 1 } }],
      ["orderLine", "create", { data: { shop: A } }],
      ["brandTerms", "findMany", { where: { shop: A } }],
    ]);
    expect(ORDER_MODELS).toContain("deliveryBooking");
  });
});
