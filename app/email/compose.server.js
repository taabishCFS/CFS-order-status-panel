// The email composer on the order page (legacy "Email" box): staff pick a template or start from a greeting, edit the message in a
// rich editor, and send it to the customer. The message goes inside the shop's normal layout and is queued like every other email.
import { enqueueEmails } from "./outbox.server";
import { lineData } from "./queue-order-emails.server";
import { renderContent, wrapInLayout } from "./render.server";
import { sanitizeEmailHtml, textOf } from "./sanitize";
import { ensureSeeded } from "./seed/index.server";
import { DEFAULT_SITE_CODE } from "./seed/sites";

export const SUBJECT_MAX = 200;
const KEY = /^[a-z0-9_.]{1,60}$/;
// Templates fired by a status change or meant for suppliers are not offered as canned replies to a customer.
export const isComposerTemplate = (key) => key !== "layout" && !key.startsWith("supplier.");

async function context(db, shop, orderId) {
  await ensureSeeded(db, shop);
  const order = await db.order.findUnique({ where: { shop_orderId: { shop, orderId } } });
  if (!order) return null;
  const [layout, lines, siteRow, defaultSite] = await Promise.all([
    db.emailTemplate.findUnique({ where: { shop_key: { shop, key: "layout" } } }),
    db.orderLine.findMany({ where: { shop, orderId } }),
    db.emailSite.findUnique({ where: { shop_code: { shop, code: order.site ?? DEFAULT_SITE_CODE } } }),
    db.emailSite.findUnique({ where: { shop_code: { shop, code: DEFAULT_SITE_CODE } } }),
  ]);
  return { order, layout, lines, site: siteRow ?? defaultSite };
}

const dataFor = (order, lines, actor) => ({
  customerName: order.customerName,
  customerEmail: order.email,
  orderNumber: order.name,
  staffName: actor.name,
  manufacturer: lines[0]?.vendor ?? "",
  lines: lines.map((l) => lineData(l)),
});

/**
 * The starting message: from a template (filled in for this order) or, with no template, a plain greeting.
 * @returns {Promise<{ok:true,to:string|null,subject:string,html:string}|{ok:false,code:string}>}
 */
export async function composeDraft(db, shop, orderId, templateKey, actor, now = new Date()) {
  const c = await context(db, shop, orderId);
  if (!c) return { ok: false, code: "no_order" };
  const data = dataFor(c.order, c.lines, actor);
  const to = c.order.email?.trim() || null;
  if (!templateKey) {
    const first = String(c.order.customerName ?? "").trim().split(/\s+/)[0] || "Customer";
    const safe = first.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
    return { ok: true, to, subject: `Your order ${c.order.name} : ${c.site.name}`, html: `<p>Dear ${safe},</p><p><br></p><p>Kind regards,<br>Customer Services</p>` };
  }
  if (!KEY.test(templateKey) || !isComposerTemplate(templateKey)) return { ok: false, code: "unknown_template" };
  const template = await db.emailTemplate.findUnique({ where: { shop_key: { shop, key: templateKey } } });
  if (!template) return { ok: false, code: "unknown_template" };
  const { subject, html } = renderContent({ template, site: c.site, data, now });
  return { ok: true, to, subject, html };
}

/** Reads { subject, html, idempotencyKey } from the browser. Returns { value } or { error }. */
export function readCompose(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { error: "bad_request" };
  const subject = typeof body.subject === "string" ? body.subject.replace(/[\r\n]+/g, " ").trim() : "";
  if (!subject) return { error: "no_subject" };
  if (subject.length > SUBJECT_MAX) return { error: "subject_too_long" };
  if (typeof body.html !== "string") return { error: "bad_request" };
  const html = sanitizeEmailHtml(body.html);
  if (!textOf(html)) return { error: "no_message" };
  const key = body.idempotencyKey;
  if (typeof key !== "string" || key.length < 1 || key.length > 80) return { error: "bad_request" };
  return { value: { subject, html, idempotencyKey: key } };
}

/** Queues the message for the customer (and the internal copy, if one is set). @returns {Promise<{ok:true,rows:object[],duplicate:boolean}|{ok:false,code:string}>} */
export async function sendComposed(db, { shop, orderId, subject, html, idempotencyKey, actor, config, now = new Date() }) {
  if (!config.enabled) return { ok: false, code: "email_off" };
  const c = await context(db, shop, orderId);
  if (!c) return { ok: false, code: "no_order" };
  const content = wrapInLayout({ layout: c.layout, site: c.site, data: dataFor(c.order, c.lines, actor), content: html, now });
  const base = {
    shop, orderId, orderName: c.order.name, templateKey: "manual", templateVersion: 0,
    from: `${c.site.fromName} <${config.fromAddress}>`, replyTo: c.site.serviceEmail, html: content, actorId: actor.id, actorName: actor.name,
  };
  const recipient = c.order.email?.trim();
  const drafts = [{ ...base, kind: "customer", recipient: recipient || null, subject, ...(recipient ? { status: "queued" } : { status: "skipped", error: "no_recipient" }), dedupeKey: `${idempotencyKey}:compose:customer` }];
  if (config.internalCopyTo) drafts.push({ ...base, kind: "internal_copy", status: "queued", recipient: config.internalCopyTo, subject: `${subject} : ${actor.name}`, dedupeKey: `${idempotencyKey}:compose:internal_copy` });
  const { rows, duplicate } = await enqueueEmails(db, drafts);
  return { ok: true, rows, duplicate };
}
