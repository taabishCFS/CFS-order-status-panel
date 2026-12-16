// Adds a product to a Shopify order, or swaps an existing line for it, in one order edit.
// Shopify then works out the new total and the balance, the same as an edit in the Shopify admin; the customer is not emailed.
import { ADD_DISCOUNT, BEGIN, COMMIT, OrderEditError, run } from "./order-edit.server.js";
import { lineText } from "./product-change.js";
import { orderDiscountPercent } from "./order-discount.js";

export { orderDiscountPercent };

const SEARCH = `#graphql
  query CfsProductSearch($query: String!) {
    productVariants(first: 20, query: $query) {
      nodes { id title sku price product { title } }
    }
  }`;
const VENDORS = `#graphql
  query CfsVendors($after: String) {
    productVendors(first: 250, after: $after) { nodes pageInfo { hasNextPage endCursor } }
  }`;
const BRAND_RANGES = `#graphql
  query CfsBrandRanges($query: String!, $after: String) {
    products(first: 100, after: $after, query: $query) {
      nodes { collections(first: 20) { nodes { id title } } }
      pageInfo { hasNextPage endCursor }
    }
  }`;
const RANGE_PRODUCTS = `#graphql
  query CfsRangeProducts($query: String!, $after: String) {
    products(first: 50, after: $after, query: $query) {
      nodes { id title configurable: metafield(namespace: "cfs_import", key: "workflow") { id } variants(first: 100) { nodes { id title sku price selectedOptions { name value } } } }
      pageInfo { hasNextPage endCursor }
    }
  }`;
const LINE = `#graphql
  query CfsReplacedLine($id: ID!) {
    order(id: $id) {
      cancelledAt
      lineItems(first: 250) { nodes { id title variantTitle quantity currentQuantity originalUnitPriceSet { shopMoney { amount } } discountAllocations { allocatedAmountSet { shopMoney { amount } } } } }
    }
  }`;
const ADD = `#graphql
  mutation CfsAddVariant($id: ID!, $variantId: ID!, $quantity: Int!) {
    orderEditAddVariant(id: $id, variantId: $variantId, quantity: $quantity, allowDuplicates: true) {
      calculatedLineItem { id title variantTitle quantity originalUnitPriceSet { shopMoney { amount } } } userErrors { field message }
    }
  }`;
const REMOVE = `#graphql
  mutation CfsRemoveLine($id: ID!, $lineItemId: ID!, $quantity: Int!) {
    orderEditSetQuantity(id: $id, lineItemId: $lineItemId, quantity: $quantity) { calculatedLineItem { id } userErrors { field message } }
  }`;

const toMinor = (amount) => Math.round(Number(amount) * 100);
const numericId = (gid) => String(gid).split("/").at(-1);

/** Variants matching the text (title, SKU), for the picker. [] for a blank search. Throws OrderEditError if Shopify cannot be read. */
export async function searchVariants(graphql, text) {
  const q = String(text ?? "").trim().slice(0, 80);
  if (!q) return [];
  const json = await (await graphql(SEARCH, { variables: { query: q } })).json();
  if (json.errors?.length) throw new OrderEditError(json.errors[0].message ?? "Shopify error", "search");
  return (json.data?.productVariants?.nodes ?? []).map((v) => ({
    id: v.id, productTitle: v.product?.title ?? "", variantTitle: v.title ?? "", sku: v.sku ?? "", priceMinor: toMinor(v.price),
  }));
}

const PAGES = 4; // at most this many pages of each list (1,000 vendors, 400 products), so one slow brand cannot run on
const quoted = (text) => `"${String(text).replace(/[\\"]/g, (c) => `\\${c}`)}"`;

async function pages(graphql, query, variables, pick) {
  const out = [];
  let after = null;
  for (let i = 0; i < PAGES; i += 1) {
    const json = await (await graphql(query, { variables: { ...variables, after } })).json();
    if (json.errors?.length) throw new OrderEditError(json.errors[0].message ?? "Shopify error", "catalogue");
    const { nodes, pageInfo } = pick(json.data);
    out.push(...(nodes ?? []));
    if (!pageInfo?.hasNextPage) break;
    after = pageInfo.endCursor;
  }
  return out;
}

const byText = (a, b) => a.localeCompare(b, "en", { sensitivity: "base" });

/** Every brand (product vendor) in the shop, A to Z. */
export async function listBrands(graphql) {
  const vendors = await pages(graphql, VENDORS, {}, (d) => d.productVendors);
  return [...new Set(vendors.map((v) => String(v).trim()).filter(Boolean))].sort(byText);
}

/** The ranges (collections) that hold at least one product of the brand: [{ id, title }] A to Z. [] when the brand has none. */
export async function listRanges(graphql, brand) {
  const name = String(brand ?? "").trim().slice(0, 120);
  if (!name) return [];
  const products = await pages(graphql, BRAND_RANGES, { query: `vendor:${quoted(name)}` }, (d) => d.products);
  const seen = new Map();
  for (const p of products) for (const c of p.collections?.nodes ?? []) if (c.id && c.title && !seen.has(c.id)) seen.set(c.id, { id: c.id, title: c.title });
  return [...seen.values()].sort((a, b) => byText(a.title, b.title));
}

const numericOf = (gid) => String(gid ?? "").split("/").at(-1);

/** The size's own name: the value of the variant's "Size" option when it has one, else its whole title. */
const sizeLabelOf = (v) => v.selectedOptions?.find((o) => /^size$/i.test(o.name))?.value || v.title || "";

/**
 * The products (one per variant) of a brand inside one range, for the picker. Each carries its Shopify product id, whether the product is
 * a configurator product (it has option data: colours and the like) and the size's name. The picker shows a configurable product once,
 * with its sizes in a Size list, and an ordinary product one variant at a time as before.
 */
export async function listRangeProducts(graphql, brand, collectionId) {
  const name = String(brand ?? "").trim().slice(0, 120);
  const numeric = /^gid:\/\/shopify\/Collection\/(\d{1,20})$/.exec(String(collectionId ?? ""))?.[1];
  if (!name || !numeric) return [];
  const products = await pages(graphql, RANGE_PRODUCTS, { query: `vendor:${quoted(name)} AND collection_id:${numeric}` }, (d) => d.products);
  return products
    .flatMap((p) => (p.variants?.nodes ?? []).map((v) => ({ id: v.id, productId: numericOf(p.id), configurable: Boolean(p.configurable?.id), sizeLabel: sizeLabelOf(v), productTitle: p.title ?? "", variantTitle: v.title ?? "", sku: v.sku ?? "", priceMinor: toMinor(v.price) })))
    .sort((a, b) => byText(a.sku || a.productTitle, b.sku || b.productTitle));
}

/** { variantId, quantity, replaceLineItemId } -> { from, to, lineId } text for the history and the new line's id (null if it could not be read). Nothing is committed unless every step worked. */
export async function changeProduct(graphql, { orderId, variantId, quantity, replaceLineItemId, note }) {
  let from = null;
  let replaceCalc = null;
  const json = await (await graphql(LINE, { variables: { id: orderId } })).json();
  if (json.errors?.length) throw new OrderEditError(json.errors[0].message ?? "Shopify error", "read");
  const order = json.data?.order;
  if (!order) throw new OrderEditError("Order not found", "read");
  if (order.cancelledAt) throw new OrderEditError("The order is cancelled", "read");
  if (replaceLineItemId) {
    const line = order.lineItems.nodes.find((n) => n.id === replaceLineItemId);
    if (!line || line.currentQuantity < 1) throw new OrderEditError("That line is no longer on the order", "read");
    from = lineText({ title: line.title, variantTitle: line.variantTitle, quantity: line.currentQuantity, totalMinor: toMinor(line.originalUnitPriceSet.shopMoney.amount) * line.currentQuantity });
    replaceCalc = `gid://shopify/CalculatedLineItem/${numericId(line.id)}`;
  }
  const percent = orderDiscountPercent(order.lineItems.nodes);

  const begin = await run(graphql, "begin", BEGIN, { id: orderId }, "orderEditBegin");
  const id = begin.calculatedOrder.id;
  const added = await run(graphql, "add", ADD, { id, variantId, quantity }, "orderEditAddVariant");
  const item = added.calculatedLineItem;
  // The new product gets the same discount percent as the rest of the order.
  if (percent > 0) await run(graphql, "discount", ADD_DISCOUNT, { id, lineItemId: item.id, discount: { description: `Order discount ${percent}%`, percentValue: percent } }, "orderEditAddLineItemDiscount");
  if (replaceCalc) {
    await run(graphql, "remove", REMOVE, { id, lineItemId: replaceCalc, quantity: 0 }, "orderEditSetQuantity");
    // The replaced item's "Configuration" price lines go with it, so the customer is not still charged for its options.
    // (A price-decrease discount sits on the line itself and goes with it.)
    const own = new RegExp(`\\[cfg:${numericId(replaceLineItemId)}:v\\d+\\]`);
    for (const n of order.lineItems.nodes) {
      if (n.currentQuantity > 0 && own.test(n.title ?? "")) await run(graphql, "remove-config", REMOVE, { id, lineItemId: `gid://shopify/CalculatedLineItem/${numericId(n.id)}`, quantity: 0 }, "orderEditSetQuantity");
    }
  }
  await run(graphql, "commit", COMMIT, { id, notifyCustomer: false, staffNote: note }, "orderEditCommit");
  const to = lineText({ title: item.title, variantTitle: item.variantTitle, quantity: item.quantity, totalMinor: toMinor(item.originalUnitPriceSet.shopMoney.amount) * item.quantity });
  // Shopify gives the added line its real id only now: it is the live line that was not on the order before the edit.
  let lineId = null;
  try {
    const again = await (await graphql(LINE, { variables: { id: orderId } })).json();
    const before = new Set(order.lineItems.nodes.map((n) => n.id));
    lineId = (again.data?.order?.lineItems?.nodes ?? []).find((n) => n.currentQuantity > 0 && !before.has(n.id))?.id ?? null;
  } catch {
    lineId = null; // the product is on the order; only its first status is skipped
  }
  return { from, to, lineId, percent, title: item.title ?? "", variantTitle: item.variantTitle ?? null };
}

/** The discount percent the order already carries (0 when none), so a price difference posted later gets the same discount. */
export async function liveDiscountPercent(graphql, orderId) {
  const json = await (await graphql(LINE, { variables: { id: orderId } })).json();
  if (json.errors?.length) throw new OrderEditError(json.errors[0].message ?? "Shopify error", "read");
  return orderDiscountPercent(json.data?.order?.lineItems?.nodes ?? []);
}

const PRODUCT_OF = `#graphql
  query CfsVariantProduct($id: ID!) { productVariant(id: $id) { id sku price product { id } } }`;

/** The numeric Shopify product id and the live price of a variant, so a configured add never trusts the browser. null when not found. */
export async function variantProduct(graphql, variantId) {
  const json = await (await graphql(PRODUCT_OF, { variables: { id: variantId } })).json();
  if (json.errors?.length) throw new OrderEditError(json.errors[0].message ?? "Shopify error", "read");
  const v = json.data?.productVariant;
  return v ? { productId: numericOf(v.product?.id), sku: v.sku ?? "", priceMinor: toMinor(v.price) } : null;
}
