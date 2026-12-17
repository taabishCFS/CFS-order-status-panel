import { describe, expect, it, vi } from "vitest";

vi.mock("../db.server", () => ({ default: {} }));
vi.mock("../shopify.server", () => ({ authenticate: {}, unauthenticated: {} }));
const { refundIdsIn, resolveOrderShop, rowIdsIn, shopsOfRefunds, shopsOfRows } = await import("./order-scope.server.js");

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

describe("rowIdsIn", () => {
  it("finds order and line ids at any depth, ignoring everything else", () => {
    const body = { lineIds: ["gid://shopify/LineItem/1", "x"], add: { orderIds: ["gid://shopify/Order/2"] }, note: "gid://shopify/Order/3 is text with more", n: 5 };
    expect(rowIdsIn(body)).toEqual({ orders: ["gid://shopify/Order/2"], lines: ["gid://shopify/LineItem/1"] });
    expect(rowIdsIn(null)).toEqual({ orders: [], lines: [] });
  });
});

describe("shopsOfRows", () => {
  it("lists the distinct stores that own the rows", async () => {
    const database = {
      order: { findMany: async () => [{ shop: A }, { shop: A }] },
      orderLine: { findMany: async () => [{ shop: B }] },
    };
    expect((await shopsOfRows(database, { orders: ["o"], lines: ["l"] })).sort()).toEqual([A, B]);
    expect(await shopsOfRows(database, { orders: [], lines: [] })).toEqual([]);
  });
});

describe("refund rows", () => {
  it("reads the refund ids a list action sends, once each, ignoring other values", () => {
    expect(refundIdsIn({ action: "remove", ids: ["a", "b", "a", 5, ""] })).toEqual(["a", "b"]);
    expect(refundIdsIn({ action: "markRefunded", id: "c" })).toEqual(["c"]);
    expect(refundIdsIn({ stage: {} })).toEqual([]);
  });
  it("finds the stores that own them", async () => {
    const database = { refundRequest: { findMany: async ({ where }) => [{ shop: A, id: "a" }, { shop: B, id: "b" }, { shop: B, id: "c" }].filter((r) => where.id.in.includes(r.id)) } };
    expect(await shopsOfRefunds(database, ["b", "c"])).toEqual([B]);
    expect((await shopsOfRefunds(database, ["a", "b"])).sort()).toEqual([A, B]);
    expect(await shopsOfRefunds(database, [])).toEqual([]);
  });
});
