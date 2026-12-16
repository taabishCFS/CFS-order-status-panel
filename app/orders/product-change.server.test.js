import { describe, expect, it, vi } from "vitest";
import { changeProduct, listBrands, orderDiscountPercent, listRangeProducts, listRanges, searchVariants } from "./product-change.server";

const ORDER = "gid://shopify/Order/5";
const VARIANT = "gid://shopify/ProductVariant/9";
const money = (amount) => ({ shopMoney: { amount } });

function shopify(handlers) {
  const calls = [];
  const graphql = vi.fn(async (query, { variables }) => {
    const name = /(?:query|mutation)\s+(\w+)/.exec(query)[1];
    calls.push({ name, variables });
    return { json: async () => handlers[name](variables) };
  });
  return { graphql, calls };
}

const happy = (over = {}) => ({
  CfsReplacedLine: () => ({ data: { order: { cancelledAt: null, lineItems: { nodes: [{ id: "gid://shopify/LineItem/3", title: "Oslo Sideboard", variantTitle: "Oak", currentQuantity: 1, originalUnitPriceSet: money("119.99") }] } } } }),
  orderEditBegin: () => ({ data: { orderEditBegin: { calculatedOrder: { id: "CO1" }, userErrors: [] } } }),
  CfsAddVariant: () => ({ data: { orderEditAddVariant: { calculatedLineItem: { id: "CL9", title: "Bergen Table", variantTitle: "Default Title", quantity: 2, originalUnitPriceSet: money("120.00") }, userErrors: [] } } }),
  CfsRemoveLine: () => ({ data: { orderEditSetQuantity: { calculatedLineItem: { id: "CL3" }, userErrors: [] } } }),
  orderEditCommit: () => ({ data: { orderEditCommit: { order: { id: ORDER }, userErrors: [] } } }),
  ...over,
});

describe("searchVariants", () => {
  it("returns nothing for a blank search without asking Shopify", async () => {
    const { graphql } = shopify({});
    expect(await searchVariants(graphql, "  ")).toEqual([]);
    expect(graphql).not.toHaveBeenCalled();
  });
  it("maps the matching variants", async () => {
    const { graphql } = shopify({ CfsProductSearch: () => ({ data: { productVariants: { nodes: [{ id: VARIANT, title: "Oak", sku: "HN-1", price: "49.5", product: { title: "Oslo" } }] } } }) });
    expect(await searchVariants(graphql, "oslo")).toEqual([{ id: VARIANT, productTitle: "Oslo", variantTitle: "Oak", sku: "HN-1", priceMinor: 4950 }]);
  });
  it("throws when Shopify reports an error", async () => {
    const { graphql } = shopify({ CfsProductSearch: () => ({ errors: [{ message: "Throttled" }] }) });
    await expect(searchVariants(graphql, "x")).rejects.toThrow("Throttled");
  });
});

describe("changeProduct", () => {
  it("adds the product in one order edit, without emailing the customer", async () => {
    const { graphql, calls } = shopify(happy());
    const out = await changeProduct(graphql, { orderId: ORDER, variantId: VARIANT, quantity: 2, replaceLineItemId: null, note: "Product added by Sam" });
    expect(out).toEqual({ from: null, to: "Bergen Table x 2 = £240.00", lineId: null, percent: 0, title: "Bergen Table", variantTitle: "Default Title" });
    expect(calls.map((c) => c.name)).toEqual(["CfsReplacedLine", "orderEditBegin", "CfsAddVariant", "orderEditCommit", "CfsReplacedLine"]);
    expect(calls[2].variables).toEqual({ id: "CO1", variantId: VARIANT, quantity: 2 });
    expect(calls[3].variables).toEqual({ id: "CO1", notifyCustomer: false, staffNote: "Product added by Sam" });
  });
  it("swaps a line: adds the new product, takes the old one off, and reports both", async () => {
    const { graphql, calls } = shopify(happy());
    const out = await changeProduct(graphql, { orderId: ORDER, variantId: VARIANT, quantity: 2, replaceLineItemId: "gid://shopify/LineItem/3", note: "n" });
    expect(out).toEqual({ from: "Oslo Sideboard (Oak) x 1 = £119.99", to: "Bergen Table x 2 = £240.00", lineId: null, percent: 0, title: "Bergen Table", variantTitle: "Default Title" });
    expect(calls.map((c) => c.name)).toEqual(["CfsReplacedLine", "orderEditBegin", "CfsAddVariant", "CfsRemoveLine", "orderEditCommit", "CfsReplacedLine"]);
    expect(calls[3].variables).toEqual({ id: "CO1", lineItemId: "gid://shopify/CalculatedLineItem/3", quantity: 0 });
  });
  it("takes the replaced line's Configuration price lines off in the same edit, and no one else's", async () => {
    const lines = [
      { id: "gid://shopify/LineItem/3", title: "Celle Wardrobe", variantTitle: null, currentQuantity: 1, originalUnitPriceSet: money("277.19") },
      { id: "gid://shopify/LineItem/30", title: "Configuration v1: Colour: White [cfg:3:v1]", variantTitle: null, currentQuantity: 1, originalUnitPriceSet: money("25.00") },
      { id: "gid://shopify/LineItem/31", title: "Configuration v2: Colour: Grey [cfg:3:v2]", variantTitle: null, currentQuantity: 1, originalUnitPriceSet: money("10.00") },
      { id: "gid://shopify/LineItem/40", title: "Other [cfg:4:v1]", variantTitle: null, currentQuantity: 1, originalUnitPriceSet: money("5.00") },
    ];
    const { graphql, calls } = shopify(happy({ CfsReplacedLine: () => ({ data: { order: { cancelledAt: null, lineItems: { nodes: lines } } } }) }));
    await changeProduct(graphql, { orderId: ORDER, variantId: VARIANT, quantity: 1, replaceLineItemId: "gid://shopify/LineItem/3", note: "n" });
    const removed = calls.filter((c) => c.name === "CfsRemoveLine").map((c) => c.variables.lineItemId);
    expect(removed).toEqual(["gid://shopify/CalculatedLineItem/3", "gid://shopify/CalculatedLineItem/30", "gid://shopify/CalculatedLineItem/31"]);
  });
  it("refuses to swap a line that is gone or on a cancelled order, before any edit begins", async () => {
    const gone = shopify(happy({ CfsReplacedLine: () => ({ data: { order: { cancelledAt: null, lineItems: { nodes: [] } } } }) }));
    await expect(changeProduct(gone.graphql, { orderId: ORDER, variantId: VARIANT, quantity: 1, replaceLineItemId: "gid://shopify/LineItem/3", note: "n" })).rejects.toThrow(/no longer/);
    expect(gone.calls.map((c) => c.name)).toEqual(["CfsReplacedLine"]);
    const cancelled = shopify(happy({ CfsReplacedLine: () => ({ data: { order: { cancelledAt: "2026-11-01", lineItems: { nodes: [] } } } }) }));
    await expect(changeProduct(cancelled.graphql, { orderId: ORDER, variantId: VARIANT, quantity: 1, replaceLineItemId: "gid://shopify/LineItem/3", note: "n" })).rejects.toThrow(/cancelled/);
  });
  it("commits nothing when adding the product fails", async () => {
    const { graphql, calls } = shopify(happy({ CfsAddVariant: () => ({ data: { orderEditAddVariant: { calculatedLineItem: null, userErrors: [{ message: "Variant not found" }] } } }) }));
    await expect(changeProduct(graphql, { orderId: ORDER, variantId: VARIANT, quantity: 1, replaceLineItemId: null, note: "n" })).rejects.toThrow("Variant not found");
    expect(calls.map((c) => c.name)).not.toContain("orderEditCommit");
  });
});

describe("brand, range and product lists", () => {
  it("lists the brands A to Z without blanks or repeats, following the pages", async () => {
    let page = 0;
    const { graphql, calls } = shopify({ CfsVendors: () => ({ data: { productVendors: page++ === 0 ? { nodes: ["Zed", "actona", " "], pageInfo: { hasNextPage: true, endCursor: "c1" } } : { nodes: ["Bentley", "Zed"], pageInfo: { hasNextPage: false } } } }) });
    expect(await listBrands(graphql)).toEqual(["actona", "Bentley", "Zed"]);
    expect(calls[1].variables.after).toBe("c1");
  });
  it("lists the ranges (collections) that hold the brand's products, once each, and none for a brand without any", async () => {
    const node = (...cs) => ({ collections: { nodes: cs.map(([id, title]) => ({ id, title })) } });
    const { graphql, calls } = shopify({ CfsBrandRanges: () => ({ data: { products: { nodes: [node(["gid://shopify/Collection/2", "Seaford"], ["gid://shopify/Collection/1", "A Line"]), node(["gid://shopify/Collection/1", "A Line"])], pageInfo: { hasNextPage: false } } } }) });
    expect(await listRanges(graphql, 'Ac"tona')).toEqual([{ id: "gid://shopify/Collection/1", title: "A Line" }, { id: "gid://shopify/Collection/2", title: "Seaford" }]);
    expect(calls[0].variables.query).toBe('vendor:"Ac\\"tona"');
    const empty = shopify({ CfsBrandRanges: () => ({ data: { products: { nodes: [node()], pageInfo: { hasNextPage: false } } } }) });
    expect(await listRanges(empty.graphql, "HUMZ")).toEqual([]);
    expect(await listRanges(empty.graphql, "  ")).toEqual([]);
  });
  it("marks a configurator product (it has option data) and uses the Size option as the size's name", async () => {
    const node = { id: "gid://shopify/Product/11539", title: "Celle Wardrobe", configurable: { id: "gid://shopify/Metafield/1" }, variants: { nodes: [{ id: "V9", title: "Default / 3100 : 2 Door", sku: "UD-11539-4752793", price: "277.19", selectedOptions: [{ name: "Color", value: "Default" }, { name: "Size", value: "3100 : 2 Door" }] }] } };
    const { graphql } = shopify({ CfsRangeProducts: () => ({ data: { products: { nodes: [node], pageInfo: { hasNextPage: false } } } }) });
    expect(await listRangeProducts(graphql, "Rauch", "gid://shopify/Collection/7")).toEqual([
      { id: "V9", productId: "11539", configurable: true, sizeLabel: "3100 : 2 Door", productTitle: "Celle Wardrobe", variantTitle: "Default / 3100 : 2 Door", sku: "UD-11539-4752793", priceMinor: 27719 },
    ]);
  });
  it("lists the brand's products in a range, one per variant, and refuses a bad range id", async () => {
    const { graphql, calls } = shopify({ CfsRangeProducts: () => ({ data: { products: { nodes: [{ title: "Oak Bed", variants: { nodes: [{ id: "V2", title: "Double", sku: "B-2", price: "300.0" }, { id: "V1", title: "King", sku: "A-1", price: "350.5" }] } }], pageInfo: { hasNextPage: false } } } }) });
    expect(await listRangeProducts(graphql, "Actona", "gid://shopify/Collection/7")).toEqual([
      { id: "V1", productId: "", configurable: false, sizeLabel: "King", productTitle: "Oak Bed", variantTitle: "King", sku: "A-1", priceMinor: 35050 },
      { id: "V2", productId: "", configurable: false, sizeLabel: "Double", productTitle: "Oak Bed", variantTitle: "Double", sku: "B-2", priceMinor: 30000 },
    ]);
    expect(calls[0].variables.query).toBe('vendor:"Actona" AND collection_id:7');
    expect(await listRangeProducts(graphql, "Actona", "nonsense")).toEqual([]);
  });
});

describe("the order's discount on the new product", () => {
  const alloc = (amount) => ({ allocatedAmountSet: money(amount) });
  const discounted = [
    { id: "gid://shopify/LineItem/3", title: "Oslo Sideboard", variantTitle: "Oak", quantity: 1, currentQuantity: 1, originalUnitPriceSet: money("619.98"), discountAllocations: [alloc("210.17")] },
    { id: "gid://shopify/LineItem/4", title: "Side Table", variantTitle: null, quantity: 1, currentQuantity: 1, originalUnitPriceSet: money("379.98"), discountAllocations: [alloc("128.81")] },
    { id: "gid://shopify/LineItem/5", title: "Delivery [svc:two_man]", variantTitle: null, quantity: 1, currentQuantity: 1, originalUnitPriceSet: money("50.00"), discountAllocations: [] },
    { id: "gid://shopify/LineItem/6", title: "Old", variantTitle: null, quantity: 1, currentQuantity: 0, originalUnitPriceSet: money("100.00"), discountAllocations: [alloc("50.00")] },
  ];
  it("works out the percent from the live items, leaving out delivery, removed and edited lines", () => {
    expect(orderDiscountPercent(discounted)).toBe(33.9);
    // an undiscounted item on the order does not water the percent down
    expect(orderDiscountPercent([...discounted, { id: "gid://shopify/LineItem/7", title: "Bed", variantTitle: null, quantity: 1, currentQuantity: 1, originalUnitPriceSet: money("699.00"), discountAllocations: [] }])).toBe(33.9);
    expect(orderDiscountPercent([])).toBe(0);
    expect(orderDiscountPercent([{ ...discounted[0], discountAllocations: [] }])).toBe(0);
    expect(orderDiscountPercent([{ ...discounted[0], currentQuantity: 2 }])).toBe(0);
  });
  it("adds the same percent to the new line in the same edit, before committing", async () => {
    const { graphql, calls } = shopify(happy({
      CfsReplacedLine: () => ({ data: { order: { cancelledAt: null, lineItems: { nodes: discounted } } } }),
      orderEditAddLineItemDiscount: () => ({ data: { orderEditAddLineItemDiscount: { addedDiscountStagedChange: { id: "D1" }, userErrors: [] } } }),
    }));
    await changeProduct(graphql, { orderId: ORDER, variantId: VARIANT, quantity: 2, replaceLineItemId: "gid://shopify/LineItem/3", note: "n" });
    const names = calls.map((c) => c.name);
    expect(names.indexOf("orderEditAddLineItemDiscount")).toBeGreaterThan(names.indexOf("CfsAddVariant"));
    expect(names.indexOf("orderEditAddLineItemDiscount")).toBeLessThan(names.indexOf("orderEditCommit"));
    expect(calls.find((c) => c.name === "orderEditAddLineItemDiscount").variables).toMatchObject({ id: "CO1", lineItemId: "CL9", discount: { percentValue: 33.9 } });
  });
  it("adds no discount when the order has none", async () => {
    const { graphql, calls } = shopify(happy());
    await changeProduct(graphql, { orderId: ORDER, variantId: VARIANT, quantity: 1, replaceLineItemId: null, note: "n" });
    expect(calls.some((c) => c.name === "orderEditAddLineItemDiscount")).toBe(false);
  });
});

describe("the new line's id", () => {
  it("is the live line that was not on the order before the edit", async () => {
    let reads = 0;
    const node = (id, currentQuantity = 1) => ({ id, title: "T", variantTitle: null, quantity: 1, currentQuantity, originalUnitPriceSet: money("10.00"), discountAllocations: [] });
    const { graphql } = shopify(happy({ CfsReplacedLine: () => ({ data: { order: { cancelledAt: null, lineItems: { nodes: reads++ === 0 ? [node("gid://shopify/LineItem/3")] : [node("gid://shopify/LineItem/3", 0), node("gid://shopify/LineItem/77")] } } } }) }));
    const out = await changeProduct(graphql, { orderId: ORDER, variantId: VARIANT, quantity: 1, replaceLineItemId: "gid://shopify/LineItem/3", note: "n" });
    expect(out.lineId).toBe("gid://shopify/LineItem/77");
  });
});
