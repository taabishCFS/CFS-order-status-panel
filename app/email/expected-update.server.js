// The order page "Email" button for the expected date (the old sendExpectedDateEmailToCustomer.php): a preview of one of three
// emails chosen from the Update Conditions and the delayed items, then "Send Email to Customer". The wording is the old page's.
// An item is delayed when its status is Delayed, or (the old page's rule) when its expected date is later than the order date plus the
// product's quoted delivery time plus 5 days. The delivery times come from the products (see lineLeadDays) and are passed in as `leadDays`.
import { labelFor } from "../../extensions/cfs-order-status/src/statuses";
import { enqueueEmails } from "./outbox.server";
import { wrapInLayout } from "./render.server";
import { ensureSeeded } from "./seed/index.server";
import { DEFAULT_SITE_CODE } from "./seed/sites";

const DELAYED_STATUS = 10;
const HIDDEN = new Set([6, 7, 9, 14, 15, 32, 34, 50]); // items in these statuses are left out, as before
const KEYS = { normal: "expected.update", refund: "expected.delay_refund", part: "expected.delay_part" };
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const LINE = /^gid:\/\/shopify\/LineItem\/\d{1,20}$/;

const BUFFER_DAYS = 5;
/** True when the expected date is later than the order's UK date + the delivery time + 5 days (the old page's rule). False when either is unknown. */
export function pastDeliveryTime(orderedAt, days, expectedDate) {
  if (!orderedAt || !Number.isFinite(days) || !expectedDate) return false;
  const limit = new Date(`${new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(orderedAt))}T00:00:00Z`);
  limit.setUTCDate(limit.getUTCDate() + days + BUFFER_DAYS);
  return expectedDate > limit.toISOString().slice(0, 10);
}

/** Delayed: status Delayed, past the quoted delivery time + 5 days, or staff chose a 50% / 75% refund condition (the items are late whatever the quoted time). */
export const isDelayedItem = ({ statusId, orderedAt, leadDays, expectedDate, refundCondition }) =>
  statusId === DELAYED_STATUS || pastDeliveryTime(orderedAt, leadDays, expectedDate) || (Boolean(refundCondition) && Boolean(expectedDate));

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const ukDay = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
const approx = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", month: "short", day: "2-digit", year: "numeric" }).replace(/^(\d+) (\w+) (\d+)$/, "$2 $1 $3");

/** Reads { action: "preview" | "send", condition, lines: [{ id, statusId, expectedDate }], idempotencyKey }. */
export function readExpectedUpdate(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { error: "bad_request" };
  const { action, condition, lines, idempotencyKey } = body;
  if (action !== "preview" && action !== "send") return { error: "bad_request" };
  if (!Array.isArray(lines) || lines.length === 0 || lines.length > 100 || !lines.every((l) => l && typeof l.id === "string" && LINE.test(l.id))) return { error: "bad_request" };
  if (action === "send" && (typeof idempotencyKey !== "string" || !idempotencyKey || idempotencyKey.length > 80)) return { error: "bad_request" };
  return {
    value: {
      action,
      condition: typeof condition === "string" ? condition.slice(0, 40) : "",
      idempotencyKey,
      lines: lines.map((l) => ({ id: l.id, statusId: Number.isInteger(l.statusId) ? l.statusId : null, expectedDate: DATE.test(l.expectedDate ?? "") ? l.expectedDate : null })),
    },
  };
}

/** Which of the three emails: "normal", "refund" (every item delayed) or "part" (some delayed). Delay offers need a fully paid order. */
export function chooseCase({ condition, items, fullyPaid, refundAlreadyOffered }) {
  const delayed = items.filter((i) => i.delayed).length;
  if (refundAlreadyOffered || condition === "NormalOrder" || !fullyPaid || delayed === 0 || condition === "WaitForEntireOrder") return "normal";
  if (items.length === 1 || delayed === items.length) return "refund";
  return condition === "OKForPartDelivery" ? "normal" : "part";
}

const TH = "padding:10px;border-bottom:1px solid #dde3e8;";
const table = (items) => `<table width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #dde3e8;border-collapse:collapse;margin:20px 0;font-size:14px;">
<tr style="background:#f0f7ff;"><th align="left" style="${TH}">Item(s)</th><th align="center" style="${TH}width:60px;">Qty</th><th align="center" style="${TH}width:200px;">Status / ETA</th></tr>
${items.map((i) => `<tr style="${i.delayed ? "background:#fff5f5;" : ""}"><td valign="top" style="${TH}">${esc(i.name)}${i.options ? `<br><span style="font-size:12px;color:#666;">${esc(i.options)}</span>` : ""}</td><td align="center" valign="top" style="${TH}">${esc(i.qty)}</td><td align="center" valign="top" style="${TH}${i.delayed ? "color:#cc0000;font-weight:bold;" : ""}">${esc(i.eta)}</td></tr>`).join("")}
</table>`;

/**
 * The three old bodies. `siteName` is the brand's full name. The old app put the refund offer paragraphs in the email for CFS only (always 75%);
 * for now every site uses the Choice wording, so every site gets them (75% unless staff chose the 50% condition). `siteCode` is kept for when sites get their own wording.
 */
export function updateBody({ kind, firstName, orderNumber, items, siteName, siteCode, percent = 75 }) {
  const hello = `<p>Dear <strong>${esc(firstName)}</strong>,</p>\n<p>Hope you are well. We have an update regarding your Order No. <strong>${esc(orderNumber)}</strong>.</p>`;
  if (kind === "refund") {
    const offer = `<p>As soon as your order is available in stock, we will be in touch to book in a delivery.</p>
<p>This situation is beyond our control as there is no stock in the UK. We sincerely apologise for the inconvenience caused.</p>
<p>To win your confidence back, we can offer to refund you <strong>${percent}%</strong> of the order value and keep the remaining <strong>${100 - percent}%</strong> as a deposit towards your order. Upon arrival of your goods you can pay the balance before delivery.</p>
<p>Please let us know how you wish to proceed.</p>`;
    return `${hello}
<p>Our suppliers have informed us that due to a container delay, the item(s) you have ordered are currently <strong>out of stock</strong>.</p>
<p>Below are the expected dates:</p>
${table(items)}
${offer}
<p>Awaiting your response.<br>Warm regards,<br>Adam<br><strong>${esc(siteName)}</strong></p>`;
  }
  if (kind === "part") {
    return `${hello}
<p>Our suppliers have informed us that due to a container delay, only part of your order is currently in stock and available for delivery. The remaining items are expected to be in stock at a later date.</p>
<p>Please find the expected dates below:</p>
${table(items)}
<p>As soon as your complete order is in stock, we will be in touch to book a delivery day and time.</p>
<p>We sincerely apologise for the inconvenience caused by this delay and assure you we will keep you updated. This situation has been beyond our control as the goods are out of stock with the manufacturers.</p>
<p>To resolve this, we can arrange a <strong>part delivery</strong> of the items currently in stock, and deliver the remaining items as soon as they arrive.</p>
<p>Please let us know:<br>
&bull; Are you happy to wait for all items and take delivery in one go?<br>
&bull; Or would you prefer a part delivery of the items currently in stock?</p>
<p>Awaiting your response.<br>Warm regards,<br>Adam<br>Customer Service<br><strong>${esc(siteName)}</strong></p>`;
  }
  return `${hello}
<p>Your order is expected to be in our warehouse on the date shown below. Once ready, our Delivery Team will be in touch to book a convenient delivery day and time with you.</p>
${table(items)}
<p>We thank you for your patience and assure you that we will keep you posted with further updates on your order.</p>
<p>Warm regards,<br>Customer Service<br><strong>${esc(siteName)}</strong></p>`;
}

/**
 * Preview or send the update. Returns { ok:true, to, subject, html, sentToday, kind, rows } or { ok:false, code }.
 * The customer gets the email and the brand's customer service address gets a copy.
 */
export async function expectedUpdate(db, { shop, orderId, request, actor, config, now = new Date(), leadDays = {} }) {
  if (request.action === "send" && !config.enabled) return { ok: false, code: "email_off" };
  await ensureSeeded(db, shop);
  const order = await db.order.findUnique({ where: { shop_orderId: { shop, orderId } } });
  if (!order) return { ok: false, code: "no_order" };
  const code = order.site ?? DEFAULT_SITE_CODE;
  const [layout, lines, siteRow, defaultSite, sent] = await Promise.all([
    db.emailTemplate.findUnique({ where: { shop_key: { shop, key: "layout" } } }),
    db.orderLine.findMany({ where: { shop, orderId } }),
    db.emailSite.findUnique({ where: { shop_code: { shop, code } } }),
    db.emailSite.findUnique({ where: { shop_code: { shop, code: DEFAULT_SITE_CODE } } }),
    db.emailOutbox.findMany({ where: { shop, orderId, templateKey: { in: Object.values(KEYS) }, kind: "customer" } }),
  ]);
  const site = siteRow ?? defaultSite;

  const today = ukDay(now);
  const byId = new Map(lines.map((l) => [l.lineId, l]));
  const given = request.lines.filter((g) => byId.has(g.id));
  const latest = given.map((g) => g.expectedDate).filter(Boolean).sort().at(-1);
  if (!latest || latest <= today) return { ok: false, code: "no_expected_date" };
  const refundCondition = request.condition === "50percRefund" || request.condition === "75percRefund";
  const items = given.filter((g) => !HIDDEN.has(g.statusId)).map((g) => {
    const line = byId.get(g.id);
    const future = g.expectedDate && g.expectedDate > today;
    return {
      name: line.title,
      options: line.variantTitle && line.variantTitle !== "Default Title" ? line.variantTitle : "",
      qty: line.quantity,
      // Staff who picked a 50% or 75% refund condition mean the items are late, whatever the product's quoted delivery time says.
      delayed: isDelayedItem({ statusId: g.statusId, orderedAt: line.orderCreatedAt, leadDays: leadDays[g.id], expectedDate: g.expectedDate, refundCondition }),
      eta: future ? `Approximate : ${approx(g.expectedDate)}` : g.statusId ? labelFor(g.statusId) : "",
    };
  });
  if (items.length === 0) return { ok: false, code: "no_items" };

  const kind = chooseCase({ condition: request.condition, items, fullyPaid: order.outstandingMinor <= 0, refundAlreadyOffered: sent.some((r) => r.templateKey === KEYS.refund) });
  const firstName = String(order.customerName ?? "").trim().split(/\s+/)[0] || "Customer";
  const subject = `Order No. ${order.name} : Order Update : ${site.name}`;
  const content = updateBody({ kind, firstName, orderNumber: order.name, items, siteName: site.name, siteCode: code, percent: request.condition === "50percRefund" ? 50 : 75 });
  const html = wrapInLayout({ layout, site, data: { customerName: order.customerName, orderNumber: order.name, lines: [] }, content, now });
  const to = order.email?.trim() || null;
  const out = { ok: true, to, subject, html, kind, sentToday: sent.some((r) => r.createdAt && ukDay(r.createdAt) === today), rows: [] };
  if (request.action === "preview") return out;
  if (!to) return { ok: false, code: "no_recipient" };

  const base = {
    shop, orderId, orderName: order.name, templateKey: KEYS[kind], templateVersion: 0,
    from: `${site.fromName} <${config.fromAddress}>`, replyTo: site.serviceEmail, html, actorId: actor.id, actorName: actor.name, status: "queued",
  };
  const key = request.idempotencyKey;
  const drafts = [{ ...base, kind: "customer", recipient: to, subject, dedupeKey: `${key}:expected:customer` }];
  if (site.serviceEmail) drafts.push({ ...base, kind: "internal_copy", recipient: site.serviceEmail, subject, dedupeKey: `${key}:expected:service_copy` });
  if (config.internalCopyTo && config.internalCopyTo !== site.serviceEmail) drafts.push({ ...base, kind: "internal_copy", recipient: config.internalCopyTo, subject: `${subject} : ${actor.name}`, dedupeKey: `${key}:expected:internal_copy` });
  const { rows } = await enqueueEmails(db, drafts);
  return { ...out, rows };
}
