// Reads a brand's variants from one store and writes a stock plan back (quantity, in/out of stock, restock date, delivery time).
// `graphql` is the Admin API function of that store (admin.graphql). A read-only store refuses every write before it reaches Shopify.
import { randomUUID } from "node:crypto";

const NS = "custom";
const mf = (alias, key) => `${alias}: metafield(namespace: "${NS}", key: "${key}") { value }`;

const READ = `#graphql
  query StockRead($q: String!, $after: String) {
    products(first: 12, query: $q, after: $after) {
      pageInfo { hasNextPage endCursor }
      nodes {
        id title vendor
        ${mf("code", "product_code")} ${mf("povr", "stock_status_override")} ${mf("inout", "inoutstock")} ${mf("due", "duedate")} ${mf("lead", "vnotificationtitle")}
        variants(first: 100) {
          nodes {
            id sku title inventoryQuantity selectedOptions { name value }
            ${mf("vcode", "variant_code")} ${mf("inout", "inoutstock")} ${mf("due", "duedate")} ${mf("lead", "vnotificationtitle")}
            ${mf("ovr", "stock_status_override")} ${mf("cut", "override_cutoff")}
            inventoryItem { id tracked inventoryLevels(first: 3) { nodes { location { id } } } }
          }
        }
      }
    }
  }`;

const DEFS = `#graphql
  query StockDefs($owner: MetafieldOwnerType!) {
    metafieldDefinitions(ownerType: $owner, namespace: "${NS}", first: 100) { nodes { key type { name } } }
  }`;

const MAX_PAGES = 200;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** One GraphQL call that waits and tries again when Shopify says "throttled". Throws a plain Error with Shopify's words on any other error. */
export async function call(graphql, query, variables = {}, { tries = 4, sleep = wait } = {}) {
  for (let n = 1; ; n += 1) {
    const res = await graphql(query, { variables });
    const body = typeof res?.json === "function" ? await res.json() : res;
    const errors = body?.errors;
    if (errors?.length) {
      const text = errors.map((e) => e.message).join("; ");
      if (n < tries && errors.some((e) => e.extensions?.code === "THROTTLED" || /throttled/i.test(e.message ?? ""))) { await sleep(1500 * n); continue; }
      throw new Error(friendly(text));
    }
    return body?.data ?? {};
  }
}

/** Shopify's access errors say "Access denied ... required access"; say what to do about it. */
export const friendly = (text) => (/access denied|required access|scope/i.test(text)
  ? `${text} (The app needs the stock permissions: run shopify app deploy and approve the new permissions on this store.)`
  : text);

const single = (v) => String(v ?? "").trim();
const vendorQuery = (names) => names.map((n) => `vendor:'${String(n).replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`).join(" OR ");

/** Every variant of the products whose brand (vendor) is one of `vendors`, as the items the stock rules expect. */
export async function readItems(graphql, vendors) {
  const names = vendors.map(single).filter(Boolean);
  if (!names.length) return [];
  const items = [];
  let after = null;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const data = await call(graphql, READ, { q: vendorQuery(names), after });
    for (const p of data.products?.nodes ?? []) {
      const variants = p.variants?.nodes ?? [];
      const productCode = single(p.code?.value);
      for (const v of variants) {
        const level = v.inventoryItem?.inventoryLevels?.nodes?.[0];
        items.push({
          variantId: v.id, productId: p.id, sku: v.sku ?? "", title: v.title ?? "", productTitle: p.title ?? "", vendor: p.vendor ?? "",
          option: (v.selectedOptions ?? []).map((o) => o.value).join(" / "),
          codes: { variantCode: single(v.vcode?.value) || (variants.length === 1 ? productCode : ""), productCode, sku: v.sku ?? "" },
          current: { qty: v.inventoryQuantity ?? 0, status: single(v.inout?.value), dueDate: single(v.due?.value), delivery: single(v.lead?.value) },
          productCurrent: { status: single(p.inout?.value), dueDate: single(p.due?.value), delivery: single(p.lead?.value) },
          productOverride: single(p.povr?.value), override: single(v.ovr?.value), overrideCutoff: single(v.cut?.value).slice(0, 10),
          inventoryItemId: v.inventoryItem?.id ?? null, tracked: Boolean(v.inventoryItem?.tracked), locationId: level?.location?.id ?? null,
        });
      }
    }
    if (!data.products?.pageInfo?.hasNextPage) return items;
    after = data.products.pageInfo.endCursor;
  }
  return items;
}

/** The type each stock field already has in this store ({ variant: { inoutstock: "single_line_text_field", ... }, product: {...} }). */
export async function readTypes(graphql) {
  const out = { variant: {}, product: {} };
  for (const [owner, key] of [["PRODUCTVARIANT", "variant"], ["PRODUCT", "product"]]) {
    const data = await call(graphql, DEFS, { owner });
    for (const d of data.metafieldDefinitions?.nodes ?? []) out[key][d.key] = d.type?.name;
  }
  return out;
}

const QTY = (key) => `#graphql
  mutation StockQty($input: InventorySetQuantitiesInput!) {
    inventorySetQuantities(input: $input) @idempotent(key: "${key}") { userErrors { field message } }
  }`;
const MFS = `#graphql
  mutation StockMeta($metafields: [MetafieldsSetInput!]!) {
    metafieldsSet(metafields: $metafields) { userErrors { field message } }
  }`;

const MFS_DELETE = `#graphql
  mutation StockClear($metafields: [MetafieldIdentifierInput!]!) {
    metafieldsDelete(metafields: $metafields) { userErrors { field message } }
  }`;

const chunks = (list, n) => { const out = []; for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n)); return out; };
const TEXT = "single_line_text_field";

/** The metafield entries one change needs. */
function metafieldsFor(ownerId, write, types) {
  const list = [];
  const add = (key, value) => list.push({ ownerId, namespace: NS, key, value: String(value), type: types[key] ?? TEXT });
  if (write.status !== undefined) add("inoutstock", write.status);
  if (write.dueDate !== undefined) add("duedate", write.dueDate);
  if (write.delivery !== undefined) add("vnotificationtitle", write.delivery);
  return list;
}

/**
 * Writes a plan. Returns { quantities, metafields, failed: [{ what, message }] }: counts of what was saved, and what Shopify refused.
 * `plan` is the result of planStock(); only the changes are written. One refused batch does not stop the rest.
 */
export async function applyPlan(graphql, plan, { types, sleep = wait, newKey = randomUUID } = {}) {
  const failed = [];
  let quantities = 0;
  let metafields = 0;
  const qty = plan.changes.filter((c) => c.write.qty !== undefined && c.item.tracked && c.item.inventoryItemId && c.item.locationId);
  const noLocation = plan.changes.filter((c) => c.write.qty !== undefined && !(c.item.tracked && c.item.inventoryItemId && c.item.locationId));
  for (const c of noLocation) failed.push({ what: c.item.sku || c.item.variantId, message: "Quantity not changed: the variant does not track stock at a location." });
  for (const batch of chunks(qty, 100)) {
    try {
      const input = { name: "available", reason: "correction", referenceDocumentUri: "app://cfs-order-status-panel/stock-update",
        quantities: batch.map((c) => ({ inventoryItemId: c.item.inventoryItemId, locationId: c.item.locationId, quantity: c.write.qty, changeFromQuantity: null })) };
      const data = await call(graphql, QTY(newKey()), { input }, { sleep });
      const errs = data.inventorySetQuantities?.userErrors ?? [];
      if (errs.length) failed.push({ what: `${batch.length} quantities`, message: errs.map((e) => e.message).join("; ") });
      else quantities += batch.length;
    } catch (e) {
      failed.push({ what: `${batch.length} quantities`, message: e.message });
      if (/read-only/i.test(e.message)) return { quantities, metafields, cleared: 0, failed };
    }
  }
  const entries = [];
  for (const c of plan.changes) entries.push(...metafieldsFor(c.item.variantId, c.write, types.variant));
  for (const p of plan.products) entries.push(...metafieldsFor(p.productId, p.write, types.product));
  for (const batch of chunks(entries, 25)) {
    try {
      const data = await call(graphql, MFS, { metafields: batch }, { sleep });
      const errs = data.metafieldsSet?.userErrors ?? [];
      if (errs.length) failed.push({ what: `${batch.length} status fields`, message: errs.map((e) => e.message).join("; ") });
      else metafields += batch.length;
    } catch (e) {
      failed.push({ what: `${batch.length} status fields`, message: e.message });
      if (/read-only/i.test(e.message)) break;
    }
  }
  // order-ahead that no longer applies: the variant's override and cut-off, and the product's override when no variant keeps one
  const clears = [];
  for (const c of plan.changes) if (c.write.clearOverride) clears.push({ ownerId: c.item.variantId, namespace: NS, key: "stock_status_override" }, { ownerId: c.item.variantId, namespace: NS, key: "override_cutoff" });
  for (const id of plan.clearProducts ?? []) clears.push({ ownerId: id, namespace: NS, key: "stock_status_override" });
  let cleared = 0;
  for (const batch of chunks(clears, 25)) {
    try {
      const data = await call(graphql, MFS_DELETE, { metafields: batch }, { sleep });
      const errs = data.metafieldsDelete?.userErrors ?? [];
      if (errs.length) failed.push({ what: `${batch.length} order-ahead fields`, message: errs.map((e) => e.message).join("; ") });
      else cleared += batch.length;
    } catch (e) {
      failed.push({ what: `${batch.length} order-ahead fields`, message: e.message });
      if (/read-only/i.test(e.message)) break;
    }
  }
  return { quantities, metafields, cleared, failed };
}
