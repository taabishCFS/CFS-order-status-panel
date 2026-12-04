// Review Eligible (legacy order page): staff mark a delivered order eligible, which sends the customer one review request email.
// Choosing "No" again only clears the flag; the email is never sent twice for an order (the send key is fixed per order).
import { readMailConfig } from "../email/config.server.js";
import { queueOrderEmails } from "../email/queue-order-emails.server.js";

export const REVIEW_TEMPLATE = "review.request";

const shape = (r) => ({ eligible: Boolean(r?.eligible), requestSent: Boolean(r?.requestSent), sentAt: r?.sentAt ?? null, updatedByName: r?.updatedByName ?? null });

export async function getOrderReview(db, shop, orderId) {
  return shape(await db.orderReview.findUnique({ where: { shop_orderId: { shop, orderId } } }));
}

/** Reads { eligible: boolean }. */
export function readReview(body) {
  return typeof body?.eligible === "boolean" ? { value: { eligible: body.eligible } } : { error: "bad_request" };
}

/**
 * Sets the flag. On Yes, the review email is queued first (if the request was not already sent), then the flag is saved.
 * @returns {Promise<{ok:true,review:object,note:string|null}|{ok:false,code:string}>}
 */
export async function setOrderReview(db, { shop, orderId, eligible, actor, config = readMailConfig(process.env) }) {
  const order = await db.order.findUnique({ where: { shop_orderId: { shop, orderId } }, select: { email: true } });
  if (!order) return { ok: false, code: "no_order" };
  const current = await getOrderReview(db, shop, orderId);
  let requestSent = current.requestSent;
  let sentAt = current.sentAt;
  let note = null;
  if (eligible && !requestSent) {
    if (!order.email?.trim()) {
      note = "Marked eligible, but no review email was sent: this order has no customer email address.";
    } else {
      const sent = await queueOrderEmails(db, { shop, orderId, request: { templateKey: REVIEW_TEMPLATE, lineIds: [], idempotencyKey: `review:${orderId}`, extras: {}, lineExtras: {} }, actor, config });
      if (!sent.ok) return { ok: false, code: sent.code };
      requestSent = true;
      sentAt = new Date();
    }
  }
  const data = { eligible, requestSent, sentAt, updatedByName: actor.name };
  const row = await db.orderReview.upsert({ where: { shop_orderId: { shop, orderId } }, create: { shop, orderId, ...data }, update: data });
  return { ok: true, review: shape(row), note };
}
