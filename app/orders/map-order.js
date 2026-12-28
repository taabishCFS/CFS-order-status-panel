// Turns a Shopify GraphQL order into plain rows. Money is kept in minor units (pence) with its currency.
import { readStatusState } from "./status-state.js";

export const toMinor = (amount) => Math.round(Number(amount) * 100);

const money = (set) => ({ minor: toMinor(set?.shopMoney?.amount ?? 0), currency: set?.shopMoney?.currencyCode ?? "GBP" });

// The site of an order as the order itself says it: the `site:<code>` tag as written, or nothing. The spelling is matched to the shop's
// sites (Settings > Site details) when the order is saved: see resolveSite.
export function siteOf({ tags }) {
  for (const tag of tags ?? []) {
    const match = /^site:(.+)$/i.exec(tag.trim());
    const written = match ? match[1].trim().slice(0, 20) : "";
    if (written) return written;
  }
  return null;
}

/**
 * The order's site spelled as the shop's sites spell it (so an old tag such as site:ud reads as UD), given the codes of those sites.
 * With no tag, a site whose code (3 letters or more) appears in the order's source name is the site (an order from the eBay channel is the eBay site).
 */
export function resolveSite({ site, sourceName }, codes = []) {
  if (site) return codes.find((c) => c.toLowerCase() === site.toLowerCase()) ?? site;
  const source = String(sourceName ?? "").toLowerCase();
  return source ? codes.find((c) => c.length >= 3 && source.includes(c.toLowerCase())) ?? null : null;
}

// A `<prefix>:<value>` tag, for fields Shopify has no column for (placeholder rule, like siteOf).
const tagValue = (tags, prefix) => {
  for (const tag of tags) {
    const m = new RegExp(`^${prefix}:(.+)$`, "i").exec(tag.trim());
    if (m && m[1].trim()) return m[1].trim();
  }
  return null;
};

export function mapOrder(shop, o) {
  const tags = o.tags ?? [];
  const status = readStatusState(o.metafield?.value ?? null);
  const createdAt = new Date(o.createdAt);
  // Delivery service charges (Update Delivery & Services) are custom lines marked [svc:...], and configuration price differences
  // are custom lines marked [cfg:...]; neither is a product, so neither is a line on the order lists.
  // Lines removed in an order edit stay on the Shopify order with a current quantity of 0; they are not on the order any more.
  const lineNodes = (o.lineItems?.nodes ?? []).filter((l) => l.currentQuantity !== 0 && !/\[(svc:[a-z_]+|cfg:\d+:v\d+)\]/.test(l.title ?? ""));
  const brandOf = (l) => l.vendor?.trim() || "Unmapped";
  // Each delivery service charge (and the reschedule charge) in pence, from its [svc:...] line, for Order Reports.
  const serviceMinor = {};
  for (const l of o.lineItems?.nodes ?? []) {
    const key = /\[svc:([a-z_]+)\]/.exec(l.title ?? "")?.[1];
    const qty = l.currentQuantity ?? l.quantity ?? 0;
    if (!key || qty <= 0) continue;
    serviceMinor[key] = (serviceMinor[key] ?? 0) + toMinor(l.originalUnitPriceSet?.shopMoney?.amount ?? 0) * qty;
  }
  const order = {
    shop,
    orderId: o.id,
    // A replacement order (made from an order's page) is tagged replacement-name:RCFS1052 and shows under that name, like the old system.
    name: tagValue(tags, "replacement-name") ?? o.name,
    createdAt,
    cancelledAt: o.cancelledAt ? new Date(o.cancelledAt) : null,
    shopifyUpdatedAt: new Date(o.updatedAt),
    customerName: o.shippingAddress?.name ?? o.billingAddress?.name ?? null,
    email: o.email ?? null,
    shippingAddress: o.shippingAddress ?? null,
    billingAddress: o.billingAddress ?? null,
    financialStatus: o.displayFinancialStatus ?? null,
    // The "current" amounts follow order edits (added or removed lines); the plain ones are what the order was placed at.
    subtotal: money(o.currentSubtotalPriceSet ?? o.subtotalPriceSet),
    discount: money(o.currentTotalDiscountsSet ?? o.totalDiscountsSet),
    shipping: money(o.currentShippingPriceSet ?? o.totalShippingPriceSet),
    total: money(o.currentTotalPriceSet ?? o.totalPriceSet),
    tags,
    sourceName: o.sourceName ?? null,
    site: siteOf({ sourceName: o.sourceName, tags }),
    orderStatusId: status.orderStatusId,
    gateway: o.paymentGatewayNames?.[0] ?? null,
    // Shopify leaves an authorised-but-not-captured amount out of "outstanding"; what is left of the total after the money received is still owed.
    outstanding: (() => {
      const shopify = money(o.totalOutstandingSet);
      if (!o.totalReceivedSet) return shopify;
      const left = Math.max(0, money(o.currentTotalPriceSet ?? o.totalPriceSet).minor - money(o.totalReceivedSet).minor);
      return left > shopify.minor ? { ...shopify, minor: left } : shopify;
    })(),
    refunded: money(o.totalRefundedSet),
    phone: o.shippingAddress?.phone ?? o.phone ?? null,
    postcode: o.shippingAddress?.zip ?? null,
    orderTakenBy: tagValue(tags, "taken-by"),
    orderSource: tagValue(tags, "source"),
    brands: [...new Set(lineNodes.map(brandOf))],
    lineStatusIds: [...new Set(lineNodes.map((l) => status.lines[l.id]?.statusId).filter((id) => id != null))],
    discountCodes: o.discountCodes ?? [],
    serviceMinor,
  };
  const lines = lineNodes.map((l) => ({
    shop,
    orderId: o.id,
    lineId: l.id,
    sku: l.sku ?? null,
    vendor: l.vendor ?? null,
    variantTitle: l.variantTitle ?? null,
    productId: l.product?.id ?? null,
    variantId: l.variant?.id ?? null,
    title: l.title,
    quantity: l.quantity,
    price: money(l.originalUnitPriceSet),
    discount: money(l.totalDiscountSet),
    properties: (l.customAttributes ?? []).map(({ key, value }) => ({ key, value })),
    lineStatusId: status.lines[l.id]?.statusId ?? null,
    expectedDate: status.lines[l.id]?.expectedDate ?? null,
    deliveryOutcome: status.lines[l.id]?.delivery ?? null,
    stockedDate: status.lines[l.id]?.stockedDate ?? null,
    cancelReason: status.lines[l.id]?.cancelReason ?? null,
    completedDate: status.lines[l.id]?.completedDate ?? null,
    statusAt: status.lines[l.id]?.statusAt ?? null,
    statusBy: status.lines[l.id]?.statusBy ?? null,
    serviceRemarks: status.lines[l.id]?.serviceRemarks ?? null,
    creditNoteAmount: status.lines[l.id]?.creditNoteAmount ?? null,
    orderCreatedAt: createdAt,
  }));
  return { order, lines };
}
