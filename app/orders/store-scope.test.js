import { describe, expect, it } from "vitest";
import { buildOrderWhere, parseListParams } from "./list-rules.js";
import { storeScope } from "./store-scope.server.js";

const other = "urbandecouk.myshopify.com";
const stores = (me, linked) => ({ findFirst: async ({ where }) => (me && where.shop === me ? { shop: me } : null), findMany: async () => linked.map((shop) => ({ shop })) });
const orders = (groups) => ({ groupBy: async () => groups });
const groups = [{ shop: other, _count: { _all: 10 } }];

describe("storeScope", () => {
  it("shows only this store when it is not linked, or no linked store has orders", async () => {
    expect(await storeScope({ store: stores(null, [other]), order: orders(groups) }, "cfs.myshopify.com")).toEqual({ shops: "cfs.myshopify.com", options: [] });
    expect(await storeScope({ store: stores("cfs.myshopify.com", []), order: orders([]) }, "cfs.myshopify.com")).toEqual({ shops: "cfs.myshopify.com", options: [] });
    expect(await storeScope({ store: stores("cfs.myshopify.com", [other]), order: orders([]) }, "cfs.myshopify.com")).toEqual({ shops: "cfs.myshopify.com", options: [] });
  });
  it("shows this store's own orders with those of every other linked store that has orders", async () => {
    expect(await storeScope({ store: stores("cfs.myshopify.com", [other]), order: orders(groups) }, "cfs.myshopify.com")).toEqual({ shops: ["cfs.myshopify.com", other], options: [{ shop: other, count: 10 }] });
  });
});

describe("list filters with several stores", () => {
  it("reads the store from the query and filters a list of shops", () => {
    expect(parseListParams(new URLSearchParams("store=all")).store).toBe("all");
    expect(buildOrderWhere(["a", "b"], parseListParams(new URLSearchParams(""))).shop).toEqual({ in: ["a", "b"] });
    expect(buildOrderWhere("a", parseListParams(new URLSearchParams(""))).shop).toBe("a");
  });
});
