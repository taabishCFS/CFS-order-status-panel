// Replacement orders (legacy replacementProduct.php / replacementProduct_a.php). From an order, staff tick the items to replace, give the reason, the
// type and who damaged them, and the app creates a NEW Shopify order for the same customer and address with those items, sets the ticked items of the
// original to Completed, and writes one Service Issue Report row per item.
//
// Our calls, agreed with the user on 21 Dec: the new order is a real Shopify order (Shopify chooses its number); it is tagged `replacement-name:RCFS1052`
// and the order mirror shows that name (R + the original number, like the old system); the customer owes nothing (items at 0.00, marked paid, the original
// price kept in the order note); no customer email is sent. Photos of the damage are required. The supplier order form is emailed for the new order (as the
// old page did) unless the staff member un-ticks it. An order of a linked store that cannot be changed (a sister store) gets its replacement created in the
// hub store; the original's items are set to Completed in our own records.
import { applyChange } from "../../extensions/cfs-order-status/src/state";
import { archiveEntries } from "../../extensions/cfs-order-status/src/archive";
import { commitChange } from "../../extensions/cfs-order-status/src/save";
import { loadState, saveState } from "../../extensions/cfs-order-status/src/store";
import statuses from "../../extensions/cfs-order-status/src/statuses.json";
import { fetchOrder } from "./fetch-order.server";
import { mapOrder } from "./map-order";
import { upsertOrder } from "./mirror.server";
import { createIssue } from "./service-issues.server";
import { queueSupplierEmails } from "./supplier-chase.server";
import { makeFiles, readPhotos, saveAttachments } from "../support/ticket-photos.server";

export const REPLACEMENT = 37;
export const COMPLETED = 6;
// The old page left out Cancelled, Returned and the other finished lines.
export const NOT_REPLACEABLE = [7, 9, 32, 58, 50];
export const TYPES = [{ value: "chargeable", label: "Rechargeable" }, { value: "free", label: "Non-rechargeable" }];
export const REASON_TYPES = [
  { value: "damaged", label: "Damaged" }, { value: "wrong_order", label: "Wrong Order" }, { value: "change_of_order", label: "Change of Order" },
  { value: "item_missing_in_warehouse", label: "Item Missing in Warehouse" },
];
export const DAMAGED_BY = [{ value: "supplier", label: "Supplier" }, { value: "warehouse", label: "Warehouse" }, { value: "driver", label: "Driver" }, { value: "customer", label: "Customer" }];
const find = (id) => statuses.find((s) => s.id === id);
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** "CFS1052" like the lists show: a bare number gets the site code in front; a name with letters stays. */
export function labelOf(site, name) {
  const text = String(name ?? "").trim();
  const digits = /^#?(\d+)$/.exec(text)?.[1];
  return site && digits ? `${String(site).toUpperCase()}${digits}` : text.replace(/^#/, "");
}

/** The replacement's number: R + the original's, and -2, -3 for later ones on the same order. */
export const replacementName = (label, existing) => `R${label}${existing > 0 ? `-${existing + 1}` : ""}`;

/** What the form starts with: the order's replaceable items by brand, and the number the replacement will show. */
export async function replacementDraft(db, shop, orderId, targetShop = shop) {
  const order = await db.order.findFirst({ where: { shop, orderId } });
  if (!order) return null;
  const label = labelOf(order.site, order.name);
  const lines = (await db.orderLine.findMany({ where: { shop, orderId, quantity: { gt: 0 } }, orderBy: { lineId: "asc" } }))
    .filter((l) => !NOT_REPLACEABLE.includes(l.lineStatusId))
    .map((l) => ({ lineId: l.lineId, title: l.title, variantTitle: l.variantTitle, sku: l.sku, brand: l.vendor?.trim() || "Unmapped", quantity: l.quantity, statusId: l.lineStatusId }));
  const existing = await db.order.count({ where: { shop: targetShop, tags: { has: `replacement-of:${label}` } } });
  return { order: { name: label, shop }, replacementName: replacementName(label, existing), lines };
}

const money = (minor) => (minor / 100).toFixed(2);
const splitName = (name) => {
  const parts = String(name ?? "").trim().split(/\s+/);
  return { firstName: parts.length > 1 ? parts.slice(0, -1).join(" ") : parts[0] || "", lastName: parts.length > 1 ? parts.at(-1) : "" };
};
const address = (a) => (a ? { ...splitName(a.name), address1: a.address1 ?? "", address2: a.address2 ?? "", city: a.city ?? "", zip: a.zip ?? "", phone: a.phone ?? "", countryCode: a.countryCodeV2 ?? "GB", ...(a.provinceCode ? { provinceCode: a.provinceCode } : {}) } : undefined);

const SOURCE = `#graphql
  query ReplacementSource($id: ID!) {
    order(id: $id) {
      currencyCode email phone
      shippingAddress { provinceCode }
      billingAddress { provinceCode }
    }
  }`;
const CREATE = `#graphql
  mutation ReplacementCreate($order: OrderCreateOrderInput!, $options: OrderCreateOptionsInput) {
    orderCreate(order: $order, options: $options) {
      order { id name lineItems(first: 100) { nodes { id sku title variant { id } } } }
      userErrors { field message }
    }
  }`;

async function run(graphql, query, variables) {
  const body = await (await graphql(query, { variables })).json();
  if (body.errors?.length) throw new Error(body.errors.map((e) => e.message).join("; "));
  return body.data;
}
const viaGraphql = (graphql) => async (_url, init) => {
  const { query, variables } = JSON.parse(init.body);
  return graphql(query, { variables });
};

/** The chargeable flag the old page worked out from who damaged the item. */
export const chargeableFor = (damagedBy) => (damagedBy === "customer" ? "Chargeable" : ["supplier", "warehouse", "driver", "courier", "manufacturer"].includes(damagedBy) ? "Non Chargeable" : null);

/**
 * input = { lineIds: [lineId], quantities?: { [lineId]: qty }, reason, type, reasonType, damagedBy?, expectedDate, ticketId? }.
 * input.photos = [{ resourceUrl, filename }] (at least one), input.emailSupplier (default true).
 * `shop`/`graphql` are the original order's store; `target` is where the new order is created (the same store, or the hub for a sister store's order).
 * `email` = { config } turns on the supplier order form email. Returns { ok: true, orderId, name, issues, warnings, supplierEmail } or { ok: false, error, message? }.
 * deps (for tests): { load, commit, sync, now, newId, makeFiles }.
 */
export async function createReplacement(db, { shop, graphql, orderId, input, actor, deps = {}, target = { shop, graphql }, email = null }) {
  const now = deps.now ?? (() => new Date().toISOString());
  const newId = deps.newId ?? (() => `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
  const reason = String(input?.reason ?? "").trim().slice(0, 1000);
  if (!reason) return { ok: false, error: "reason_needed" };
  if (!TYPES.some((t) => t.value === input?.type)) return { ok: false, error: "type_needed" };
  if (!REASON_TYPES.some((t) => t.value === input?.reasonType)) return { ok: false, error: "reason_type_needed" };
  if (!DAY.test(String(input?.expectedDate ?? ""))) return { ok: false, error: "expected_date_needed" };
  const damagedBy = input?.reasonType === "item_missing_in_warehouse" ? "" : String(input?.damagedBy ?? "");
  if (damagedBy && !DAMAGED_BY.some((d) => d.value === damagedBy)) return { ok: false, error: "bad_request" };
  const ids = [...new Set(Array.isArray(input?.lineIds) ? input.lineIds.map(String) : [])];
  if (!ids.length) return { ok: false, error: "no_lines" };
  const photos = readPhotos(input?.photos, { required: true });
  if (photos.error) return { ok: false, error: photos.error };

  const draft = await replacementDraft(db, shop, orderId, target.shop);
  if (!draft) return { ok: false, error: "no_order" };
  const picked = draft.lines.filter((l) => ids.includes(l.lineId));
  if (picked.length !== ids.length) return { ok: false, error: "line_not_replaceable" };
  if (new Set(picked.map((l) => l.brand)).size > 1) return { ok: false, error: "more_than_one_brand" };
  const qtyOf = (l) => {
    const q = Number(input?.quantities?.[l.lineId] ?? l.quantity);
    return Number.isInteger(q) && q >= 1 && q <= l.quantity ? q : null;
  };
  if (picked.some((l) => qtyOf(l) === null)) return { ok: false, error: "bad_qty" };

  const original = await db.order.findFirst({ where: { shop, orderId } });
  const storedLines = await db.orderLine.findMany({ where: { shop, orderId, lineId: { in: ids } } });
  const stored = new Map(storedLines.map((l) => [l.lineId, l]));
  const source = (await run(graphql, SOURCE, { id: orderId })).order;
  if (!source) return { ok: false, error: "no_order" };
  const fromJson = (v) => { try { return typeof v === "string" ? JSON.parse(v) : v; } catch { return null; } };
  const ship = fromJson(original.shippingAddress);
  const bill = fromJson(original.billingAddress);
  const label = draft.order.name;
  const name = draft.replacementName;
  const currency = source.currencyCode;
  const tags = [`replacement-name:${name}`, `replacement-of:${label}`, `taken-by:${actor?.name ?? "Staff"}`, ...(original.site ? [`site:${original.site}`] : [])];
  const priceNote = picked.map((l) => `${qtyOf(l)} x ${l.title}${l.variantTitle ? ` (${l.variantTitle})` : ""} at ${money(stored.get(l.lineId)?.priceMinor ?? 0)} each`).join("; ");
  const note = `Replacement of ${label}. Reason: ${reason} | ${REASON_TYPES.find((r) => r.value === input.reasonType).label}${damagedBy ? ` | by ${damagedBy}` : ""} | ${TYPES.find((t) => t.value === input.type).label}. Original prices: ${priceNote}.`.slice(0, 5000);

  // The photos become Shopify Files in the store the new order is made in.
  let files;
  try { files = await (deps.makeFiles ?? makeFiles)(target.graphql, photos.value, `Replacement of ${label}`); } catch (e) { return { ok: false, error: "shopify", message: `The photos could not be saved: ${e instanceof Error ? e.message : e}` }; }

  const created = (await run(target.graphql, CREATE, {
    order: {
      email: source.email ?? original.email ?? undefined, phone: source.phone ?? undefined, currency,
      shippingAddress: address({ ...ship, provinceCode: source.shippingAddress?.provinceCode }), billingAddress: address({ ...bill, provinceCode: source.billingAddress?.provinceCode }),
      tags, note, sourceName: "replacement", financialStatus: "PAID", test: false,
      lineItems: picked.map((l) => {
        const s = stored.get(l.lineId);
        return {
          quantity: qtyOf(l), title: l.title, variantTitle: l.variantTitle ?? undefined, sku: l.sku ?? undefined, vendor: s?.vendor ?? undefined,
          ...(s?.variantId ? { variantId: s.variantId } : {}), ...(s?.productId ? { productId: s.productId } : {}),
          priceSet: { shopMoney: { amount: "0.00", currencyCode: currency } }, requiresShipping: true, taxable: false,
          properties: (Array.isArray(s?.properties) ? s.properties : []).filter((p) => p?.key && p?.value).map((p) => ({ name: String(p.key), value: String(p.value) })),
        };
      }),
    },
    options: { sendReceipt: false, sendFulfillmentReceipt: false, inventoryBehaviour: "BYPASS" },
  })).orderCreate;
  if (created.userErrors?.length) return { ok: false, error: "shopify", message: created.userErrors.map((e) => e.message).join("; ") };
  const made = created.order;
  const warnings = [];
  // The new order lives in the target store; the original's record is kept where its own store keeps it (our table for a sister store).
  const gqlOf = (id) => (id === orderId ? graphql : target.graphql);
  const load = deps.load ?? ((id) => loadState(id, viaGraphql(gqlOf(id))));
  const commit = deps.commit ?? ((id, current, next, digest) => { const f = viaGraphql(gqlOf(id)); return commitChange(id, current, next, digest, { archive: (i, e) => archiveEntries(i, e, f), save: (i, st, d) => saveState(i, st, d, f) }); });
  const sync = deps.sync ?? (async (id) => upsertOrder(db, mapOrder(id === orderId ? shop : target.shop, await fetchOrder(gqlOf(id), id))));
  const stamp = { actor, now: now() };

  // The new order and each of its items start as Replacement (37).
  try {
    const loaded = await load(made.id);
    const lineIds = made.lineItems.nodes.map((n) => n.id);
    let next = applyChange(loaded.state, { scope: "lines", lineIds, status: find(REPLACEMENT), allLineIds: lineIds, entryId: newId(), ...stamp });
    next = applyChange(next, { scope: "order", lineIds: [], status: find(REPLACEMENT), allLineIds: lineIds, entryId: newId(), ...stamp });
    const saved = await commit(made.id, loaded.state, next, loaded.digest);
    if (!saved.ok) warnings.push(`The new order was created but its Replacement status could not be saved: ${saved.message ?? saved.reason}`);
  } catch (e) {
    warnings.push(`The new order was created but its Replacement status could not be saved: ${e instanceof Error ? e.message : e}`);
  }
  // The ticked items of the original are Completed, as on the old page.
  try {
    const loaded = await load(orderId);
    const all = (await db.orderLine.findMany({ where: { shop, orderId, quantity: { gt: 0 } }, select: { lineId: true } })).map((l) => l.lineId);
    const next = applyChange(loaded.state, { scope: "lines", lineIds: ids, status: find(COMPLETED), allLineIds: all, entryId: newId(), ...stamp });
    const saved = await commit(orderId, loaded.state, next, loaded.digest);
    if (!saved.ok) warnings.push(`The original items could not be set to Completed: ${saved.message ?? saved.reason}`);
  } catch (e) {
    warnings.push(`The original items could not be set to Completed: ${e instanceof Error ? e.message : e}`);
  }
  // Keep our copies of both orders up to date.
  for (const id of [made.id, orderId]) {
    try { await sync(id); } catch (e) { warnings.push(`The order list copy of ${id.split("/").pop()} could not be refreshed: ${e instanceof Error ? e.message : e}`); }
  }
  // One Service Issue Report row per item.
  const today = now().slice(0, 10);
  let issues = 0;
  for (const l of picked) {
    const s = stored.get(l.lineId);
    try {
      await createIssue(db, target.shop, {
        raisedDate: today, expectedDate: input.expectedDate, orderNo: label, brand: l.brand, item: `${l.title}${l.variantTitle ? ` (${l.variantTitle})` : ""}`.slice(0, 300), code: l.sku ?? undefined,
        remark: `${reason} | ${REASON_TYPES.find((r) => r.value === input.reasonType).label} | ${name}`.slice(0, 2000), qty: qtyOf(l), process: "Replacement",
        ...(chargeableFor(damagedBy) ? { chargeable: chargeableFor(damagedBy) } : {}), status: "Open", price: money(s?.priceMinor ?? 0), takenBy: actor?.name,
      }, actor ?? { name: "Staff" });
      issues += 1;
    } catch (e) { warnings.push(`A Service Issue Report row could not be saved: ${e instanceof Error ? e.message : e}`); }
  }
  // The photos are kept on the original order's Damage Items (against the first ticked item) and on the ticket it was raised from.
  try {
    const first = picked[0];
    const s = stored.get(first.lineId);
    for (const f of files) {
      await db.damageItem.create({ data: { shop, orderId, orderName: label, lineId: first.lineId, title: first.title, sku: first.sku ?? null, vendor: s?.vendor ?? null, qty: qtyOf(first), reason: `${reason} | ${name}`.slice(0, 1000), fileId: f.fileId, fileUrl: f.fileUrl, addedBy: actor?.name ?? "Staff" } });
    }
    if (input.ticketId) await saveAttachments(db, target.shop, String(input.ticketId), files, actor);
  } catch (e) { warnings.push(`The photos could not be listed under Damage Items: ${e instanceof Error ? e.message : e}`); }
  // Email the supplier the order form for the new order, like the old page.
  let supplierEmail = null;
  if (email?.config && input.emailSupplier !== false) {
    try {
      const r = await (deps.emailSuppliers ?? queueSupplierEmails)(db, { shop: target.shop, request: { action: "order", lineIds: null, orderIds: [made.id], idempotencyKey: `replacement:${made.id}`, dryRun: false }, actor: { id: actor?.id ?? null, name: actor?.name ?? "Staff" }, config: email.config });
      supplierEmail = r.ok ? { emails: r.emails, handOrdered: r.handOrdered, noSupplier: r.noSupplier } : { code: r.code };
      if (!r.ok) warnings.push(r.code === "email_off" ? "Email is off, so the supplier was not emailed." : `The supplier was not emailed (${r.code}).`);
      else if (r.noSupplier?.length) warnings.push(`No supplier email saved for ${r.noSupplier.join(", ")}: the order form was not sent.`);
    } catch (e) { warnings.push(`The supplier order form could not be emailed: ${e instanceof Error ? e.message : e}`); }
  }
  // The support tickets about the original order now also show on the replacement, and the ticket it was raised from is linked.
  try {
    const newName = name;
    const have = new Set();
    const toLink = [...(await db.supportTicketOrder.findMany({ where: { shop: target.shop, orderId } })).map((r) => r.ticketId)];
    if (input.ticketId) toLink.push(String(input.ticketId));
    for (const ticketId of toLink) {
      if (have.has(ticketId)) continue;
      have.add(ticketId);
      if (await db.supportTicketOrder.findFirst({ where: { shop: target.shop, ticketId, orderId: made.id }, select: { ticketId: true } })) continue;
      await db.supportTicketOrder.create({ data: { shop: target.shop, ticketId, orderId: made.id, orderShop: target.shop, orderName: newName, matchedBy: "replacement" } });
      await db.supportEvent.create({ data: { shop: target.shop, ticketId, actorName: actor?.name ?? "Staff", kind: "linked", detail: `replacement order ${newName}` } });
    }
  } catch (e) { warnings.push(`The support tickets could not be linked to the replacement: ${e instanceof Error ? e.message : e}`); }
  return { ok: true, orderId: made.id, name, issues, warnings, supplierEmail };
}
