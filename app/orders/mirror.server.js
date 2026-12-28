import { resolveSite } from "./map-order.js";
// Saves one mapped order and its lines. Safe to repeat; an older copy never replaces a newer one.
const LIMITS = { maxWait: 10000, timeout: 20000 };

/** The codes of the sites there are (the hub's, else this shop's own). Empty when they cannot be read. */
async function siteCodes(tx, shop) {
  if (typeof tx.emailSite?.findMany !== "function") return [];
  const hub = typeof tx.store?.findFirst === "function" ? (await tx.store.findFirst({ where: { isHub: true }, select: { shop: true } }))?.shop : null;
  return (await tx.emailSite.findMany({ where: { shop: hub ?? shop }, select: { code: true } })).map((r) => r.code);
}

const json = (value) => (value == null ? null : JSON.stringify(value));

function orderColumns(o) {
  return {
    shop: o.shop,
    orderId: o.orderId,
    name: o.name,
    createdAt: o.createdAt,
    cancelledAt: o.cancelledAt,
    shopifyUpdatedAt: o.shopifyUpdatedAt,
    customerName: o.customerName,
    email: o.email,
    shippingAddress: json(o.shippingAddress),
    billingAddress: json(o.billingAddress),
    financialStatus: o.financialStatus,
    currency: o.total.currency,
    subtotalMinor: o.subtotal.minor,
    discountMinor: o.discount.minor,
    shippingMinor: o.shipping.minor,
    totalMinor: o.total.minor,
    tags: o.tags,
    sourceName: o.sourceName,
    site: o.site,
    orderStatusId: o.orderStatusId,
    gateway: o.gateway,
    outstandingMinor: o.outstanding.minor,
    refundedMinor: o.refunded.minor,
    phone: o.phone,
    postcode: o.postcode,
    orderTakenBy: o.orderTakenBy,
    orderSource: o.orderSource,
    brands: o.brands,
    lineStatusIds: o.lineStatusIds,
    discountCodes: o.discountCodes ?? [],
    serviceMinor: o.serviceMinor ?? {},
  };
}

const lineColumns = (l, archived) => ({
  shop: l.shop,
  orderId: l.orderId,
  lineId: l.lineId,
  sku: l.sku,
  vendor: l.vendor,
  variantTitle: l.variantTitle,
  productId: l.productId,
  variantId: l.variantId,
  title: l.title,
  quantity: l.quantity,
  currency: l.price.currency,
  priceMinor: l.price.minor,
  discountMinor: l.discount.minor,
  properties: l.properties,
  lineStatusId: l.lineStatusId,
  expectedDate: l.expectedDate,
  deliveryOutcome: l.deliveryOutcome,
  stockedDate: l.stockedDate,
  cancelReason: l.cancelReason ?? null,
  completedDate: l.completedDate ?? null,
  statusAt: l.statusAt ? new Date(l.statusAt) : null,
  statusBy: l.statusBy ?? null,
  serviceRemarks: l.serviceRemarks ?? null,
  orderCreatedAt: l.orderCreatedAt,
  orderArchived: archived,
});

/**
 * A line set to Awaiting Credit Note with an amount gets a CreditNote record (the Credit Note page), which outlives the status.
 * The amount is only taken again when the line is given Awaiting Credit Note anew, so a change typed on the page is kept.
 */
async function keepCreditNotes(tx, order, lines) {
  const owed = lines.filter((l) => l.creditNoteAmount);
  if (!owed.length || !tx.creditNote) return;
  const known = new Map((await tx.creditNote.findMany({ where: { shop: order.shop, lineId: { in: owed.map((l) => l.lineId) } } })).map((c) => [c.lineId, c]));
  for (const l of owed) {
    const amountMinor = Math.round(Number(l.creditNoteAmount) * 100);
    const stampAt = l.statusAt ? new Date(l.statusAt) : null;
    const had = known.get(l.lineId);
    if (!had) {
      await tx.creditNote.create({ data: { shop: order.shop, orderId: order.orderId, lineId: l.lineId, orderName: order.name, amountMinor, stampAt, updatedByName: l.statusBy ?? null } });
    } else if ((had.stampAt?.getTime() ?? null) !== (stampAt?.getTime() ?? null)) {
      await tx.creditNote.update({ where: { id: had.id }, data: { amountMinor, stampAt, orderName: order.name, updatedByName: l.statusBy ?? null } });
    }
  }
}

/** Returns { outcome: "saved" | "stale" }. Throws when the database fails, so the caller can retry. */
export async function upsertOrder(db, { order, lines }) {
  return db.$transaction(async (tx) => {
    const where = { shop_orderId: { shop: order.shop, orderId: order.orderId } };
    const existing = await tx.order.findUnique({ where });
    if (existing && existing.shopifyUpdatedAt > order.shopifyUpdatedAt) return { outcome: "stale" };
    // The site spelled as the shop's sites spell it; an order with no site belongs to the store's default site (set on the Stores page).
    const resolved = resolveSite(order, await siteCodes(tx, order.shop));
    const withSite = resolved ? { ...order, site: resolved } : { ...order, site: (await tx.store.findUnique({ where: { shop: order.shop }, select: { siteCode: true } }))?.siteCode ?? null };
    const data = orderColumns(withSite);
    await tx.order.upsert({ where, create: data, update: data });
    await tx.orderLine.deleteMany({ where: { shop: order.shop, orderId: order.orderId } });
    if (lines.length) await tx.orderLine.createMany({ data: lines.map((l) => lineColumns(l, existing?.archivedAt != null)) });
    await keepCreditNotes(tx, order, lines);
    return { outcome: "saved" };
  }, LIMITS);
}
