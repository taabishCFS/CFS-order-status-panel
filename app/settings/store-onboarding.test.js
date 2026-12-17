import { describe, expect, it, vi } from "vitest";

const backfill = vi.hoisted(() => ({ backfillPage: vi.fn() }));
vi.mock("../orders/backfill.server.js", () => backfill);
const { onboardStore } = await import("./store-setup.server.js");

const SHOP = "new.myshopify.com";
const vendors = async () => ({ json: async () => ({ data: { productVendors: { nodes: ["Rauch"], pageInfo: { hasNextPage: false, endCursor: null } } } }) });
const makeDb = (count) => {
  const stores = [];
  const vendorRows = [];
  return {
    stores, vendorRows,
    $transaction: async (ops) => Promise.all(ops),
    store: { findUnique: async ({ where }) => stores.find((s) => s.shop === where.shop) ?? null, create: async ({ data }) => { stores.push(data); } },
    shopVendor: { deleteMany: async () => {}, upsert: async ({ create }) => { vendorRows.push(create.name); } },
    order: { count: async () => count },
  };
};

describe("onboardStore", () => {
  it("adds the store, reads its brands and copies its existing orders page by page", async () => {
    backfill.backfillPage.mockReset();
    backfill.backfillPage.mockResolvedValueOnce({ count: 25, hasNext: true, endCursor: "c1" }).mockResolvedValueOnce({ count: 10, hasNext: false, endCursor: null });
    const db = makeDb(0);
    expect(await onboardStore(db, { shop: SHOP, graphql: vendors })).toEqual({ orders: 35 });
    expect(db.stores).toEqual([{ shop: SHOP, name: "new" }]);
    expect(db.vendorRows).toEqual(["Rauch"]);
    expect(backfill.backfillPage.mock.calls.map((c) => c[0].after)).toEqual([null, "c1"]);
  });
  it("copies no orders when the store already has some, and survives a failing step", async () => {
    backfill.backfillPage.mockReset();
    expect(await onboardStore(makeDb(5), { shop: SHOP, graphql: vendors })).toEqual({ orders: 0 });
    expect(backfill.backfillPage).not.toHaveBeenCalled();
    backfill.backfillPage.mockRejectedValue(new Error("rate limited"));
    expect(await onboardStore(makeDb(0), { shop: SHOP, graphql: async () => { throw new Error("down"); } })).toEqual({ orders: 0 });
  });
});
