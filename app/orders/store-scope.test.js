import { describe, expect, it } from "vitest";
import { buildOrderWhere, parseListParams } from "./list-rules.js";
import { storeScope } from "./store-scope.server.js";

const env = { READ_ONLY_SHOPS: "urbandecouk.myshopify.com, b3ab82-4.myshopify.com" };
const db = (groups) => ({ order: { groupBy: async () => groups } });
const groups = [{ shop: "urbandecouk.myshopify.com", _count: { _all: 10 } }];

describe("storeScope", () => {
  it("shows only this store when there are no read-only stores or none with orders", async () => {
    expect(await storeScope(db([]), "cfs.myshopify.com", "all", {})).toEqual({ shops: "cfs.myshopify.com", options: [] });
    expect(await storeScope(db([]), "cfs.myshopify.com", "all", env)).toEqual({ shops: "cfs.myshopify.com", options: [] });
  });
  it("offers the other stores that have orders", async () => {
    const r = await storeScope(db(groups), "cfs.myshopify.com", "", env);
    expect(r).toEqual({ shops: "cfs.myshopify.com", options: [{ shop: "urbandecouk.myshopify.com", count: 10 }] });
  });
  it("can show one other store or all stores, and ignores a store that is not on the list", async () => {
    expect((await storeScope(db(groups), "cfs.myshopify.com", "urbandecouk.myshopify.com", env)).shops).toBe("urbandecouk.myshopify.com");
    expect((await storeScope(db(groups), "cfs.myshopify.com", "all", env)).shops).toEqual(["cfs.myshopify.com", "urbandecouk.myshopify.com"]);
    expect((await storeScope(db(groups), "cfs.myshopify.com", "evil.myshopify.com", env)).shops).toBe("cfs.myshopify.com");
  });
});

describe("list filters with several stores", () => {
  it("reads the store from the query and filters a list of shops", () => {
    expect(parseListParams(new URLSearchParams("store=all")).store).toBe("all");
    expect(buildOrderWhere(["a", "b"], parseListParams(new URLSearchParams(""))).shop).toEqual({ in: ["a", "b"] });
    expect(buildOrderWhere("a", parseListParams(new URLSearchParams(""))).shop).toBe("a");
  });
});
