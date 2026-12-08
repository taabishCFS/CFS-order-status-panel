// Review Eligible (legacy order page): staff mark a delivered order eligible, which sends the Trustpilot invitation for it, once. Trustpilot then
// emails the customer (as in the old system, which copied nothing to the customer itself). Choosing "No" again only clears the flag.
import { enqueueEmails } from "../email/outbox.server.js";
import { readMailConfig } from "../email/config.server.js";
import { DEFAULT_SITE_CODE } from "../email/seed/sites.js";
import { ensureSeeded } from "../email/seed/index.server.js";
import { wrapInLayout } from "../email/render.server.js";
import { buildTrustpilotInvitation } from "./trustpilot-invitation.js";

export const TRUSTPILOT_TEMPLATE = "trustpilot.invitation";

const shape = (r) => ({ eligible: Boolean(r?.eligible), requestSent: Boolean(r?.requestSent), sentAt: r?.sentAt ?? null, updatedByName: r?.updatedByName ?? null });

/** Product page links and pictures for the invitation, from Shopify. Best effort: a failure just leaves them out. Returns Map(productId -> { url, imageUrl }). */
export async function fetchProductInfo(graphql, productIds) {
  const ids = [...new Set(productIds.filter(Boolean))].slice(0, 50);
  const info = new Map();
  if (!ids.length) return info;
  try {
    const res = await graphql(`#graphql
      query Products($ids: [ID!]!) { nodes(ids: $ids) { ... on Product { id onlineStoreUrl featuredMedia { preview { image { url } } } } } }`, { variables: { ids } });
    const json = await res.json();
    for (const n of json?.data?.nodes ?? []) if (n?.id) info.set(n.id, { url: n.onlineStoreUrl ?? null, imageUrl: n.featuredMedia?.preview?.image?.url ?? null });
  } catch (error) {
    console.error("Trustpilot product info failed", error?.message ?? error);
  }
  return info;
}

export async function getOrderReview(db, shop, orderId) {
  return shape(await db.orderReview.findUnique({ where: { shop_orderId: { shop, orderId } } }));
}

/** Reads { eligible: boolean }. */
export function readReview(body) {
  return typeof body?.eligible === "boolean" ? { value: { eligible: body.eligible } } : { error: "bad_request" };
}

/**
 * Sets the flag. On Yes, the Trustpilot invitation is queued first (if it was not already sent), then the flag is saved.
 * productInfo: optional Map(productId -> { url, imageUrl }) so the invitation can link each product.
 * @returns {Promise<{ok:true,review:object,note:string|null}|{ok:false,code:string}>}
 */
export async function setOrderReview(db, { shop, orderId, eligible, actor, productInfo = new Map(), config = readMailConfig(process.env) }) {
  const order = await db.order.findUnique({ where: { shop_orderId: { shop, orderId } }, select: { name: true, customerName: true, email: true, site: true } });
  if (!order) return { ok: false, code: "no_order" };
  const current = await getOrderReview(db, shop, orderId);
  let requestSent = current.requestSent;
  let sentAt = current.sentAt;
  let note = null;
  if (eligible && !requestSent) {
    await ensureSeeded(db, shop);
    const [lines, siteRow, defaultSite, layout] = await Promise.all([
      db.orderLine.findMany({ where: { shop, orderId } }),
      db.emailSite.findUnique({ where: { shop_code: { shop, code: order.site ?? DEFAULT_SITE_CODE } } }),
      db.emailSite.findUnique({ where: { shop_code: { shop, code: DEFAULT_SITE_CODE } } }),
      db.emailTemplate.findUnique({ where: { shop_key: { shop, key: "layout" } } }),
    ]);
    const site = siteRow ?? defaultSite;
    // The brand's own Trustpilot address (Settings), else the one address on the server.
    const inviteTo = site?.trustpilotInviteEmail?.trim() || config.trustpilotInviteTo;
    if (!order.email?.trim()) {
      note = "Marked eligible, but no Trustpilot invitation was sent: this order has no customer email address.";
    } else if (!inviteTo) {
      note = "Marked eligible, but no Trustpilot invitation was sent: this brand has no Trustpilot invitation address. Add it under Settings, Trustpilot invitation addresses.";
    } else {
      if (!config.enabled) return { ok: false, code: "email_off" };
      const invitation = buildTrustpilotInvitation({
        siteName: site.name,
        orderNumber: order.name,
        customerName: order.customerName,
        customerEmail: order.email,
        products: lines.filter((l) => l.quantity > 0).map((l) => ({ productUrl: productInfo.get(l.productId)?.url, imageUrl: productInfo.get(l.productId)?.imageUrl, name: l.title, sku: l.sku, brand: l.vendor })),
      });
      const subject = invitation.subject;
      // Same look as the other CFS emails: the content goes inside the shop's layout.
      const html = layout ? wrapInLayout({ layout, site, data: { customerName: order.customerName, customerEmail: order.email, orderNumber: order.name }, content: invitation.html }) : invitation.html;
      const sent = await enqueueEmails(db, [{
        shop, orderId, orderName: order.name, templateKey: TRUSTPILOT_TEMPLATE, templateVersion: 0, kind: "trustpilot", recipient: inviteTo,
        from: `${site.fromName} <${config.fromAddress}>`, replyTo: site.serviceEmail, subject, html, status: "queued", actorId: actor.id, actorName: actor.name,
        dedupeKey: `trustpilot:${orderId}`,
      }]);
      void sent;
      requestSent = true;
      sentAt = new Date();
    }
  }
  const data = { eligible, requestSent, sentAt, updatedByName: actor.name };
  const row = await db.orderReview.upsert({ where: { shop_orderId: { shop, orderId } }, create: { shop, orderId, ...data }, update: data });
  return { ok: true, review: shape(row), note };
}
