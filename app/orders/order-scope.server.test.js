import { describe, expect, it, vi } from "vitest";

vi.mock("../db.server", () => ({ default: {} }));
vi.mock("../shopify.server", () => ({ authenticate: {}, unauthenticated: {} }));
const { resolveOrderShop } = await import("./order-scope.server.js");

const A = "hub.myshopify.com";
const B = "ud.myshopify.com";
const ORDER = "gid://shopify/Order/7";
const db = ({ orders, linked }) => ({
  order: { findFirst: async ({ where }) => orders.find((o) => o.orderId === where.orderId && (where.shop.not ? o.shop !== where.shop.not : o.shop === where.shop)) ?? null },
  store: { findFirst: async ({ where }) => (linked.includes(where.shop) && where.linked === true ? { shop: where.shop } : null) },
});

describe("resolveOrderShop", () => {
  it("is this store for its own order, and for an order nobody has", async () => {
    expect(await resolveOrderShop(db({ orders: [{ orderId: ORDER, shop: A }], linked: [A, B] }), A, ORDER)).toBe(A);
    expect(await resolveOrderShop(db({ orders: [], linked: [A, B] }), A, ORDER)).toBe(A);
  });
  it("is the other store when it is linked and holds the order", async () => {
    expect(await resolveOrderShop(db({ orders: [{ orderId: ORDER, shop: B }], linked: [A, B] }), A, ORDER)).toBe(B);
  });
  it("stays on this store when the other store is not linked", async () => {
    expect(await resolveOrderShop(db({ orders: [{ orderId: ORDER, shop: B }], linked: [A] }), A, ORDER)).toBe(A);
  });
});
