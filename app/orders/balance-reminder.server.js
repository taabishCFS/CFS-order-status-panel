// The old cronInstockBalance job and its manual button: "Gentle Reminder: Balance Payment".
// An order is chased when it still owes money, is not cancelled, and every open line is In Stock (status 4).
// The email goes to the customer, with copies to the brand's customer service address and the admin copy address.
// The pay link is Shopify's own order payment page (order.paymentCollectionDetails.additionalPaymentCollectionUrl).
import { enqueueEmails } from "../email/outbox.server.js";
import { wrapInLayout } from "../email/render.server.js";
import { ensureSeeded } from "../email/seed/index.server.js";
import { DEFAULT_SITE_CODE } from "../email/seed/sites.js";
import { run } from "./service-issues.server.js";

export const IN_STOCK = 4;
// Lines in these statuses are ignored when deciding (the old job's list: Completed, Deleted, Order Failed, Awaiting V12 Approval, Awaiting Payment).
export const IGNORED_LINE_STATUSES = [6, 9, 32, 58, 50];
// The old job copied this address on every reminder. BALANCE_COPY_TO (comma separated) replaces it.
export const OLD_ADMIN_COPY = "prvnupdy@gmail.com";
export const REPEAT_DAYS = 7;

export const copyRecipients = (env = process.env) => {
  const set = String(env.BALANCE_COPY_TO ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return set.length ? set : [OLD_ADMIN_COPY];
};

/** Is every line that counts In Stock? (at least one counting line). */
export const allInStock = (lineStatuses) => {
  const counting = lineStatuses.filter((s) => !IGNORED_LINE_STATUSES.includes(s));
  return counting.length > 0 && counting.every((s) => s === IN_STOCK);
};

const esc = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const money = (minor) => `£${(minor / 100).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const ukDate = (d) => { const x = new Date(d); return `${String(x.getUTCDate()).padStart(2, "0")}/${String(x.getUTCMonth() + 1).padStart(2, "0")}/${x.getUTCFullYear()}`; };

/** The old email text, with Shopify's pay link (no button when Shopify gave none). */
export function reminderContent({ site, order, payUrl }) {
  const orderNo = String(order.name).replace(/^#/, "");
  const paid = Math.max(0, order.totalMinor - order.outstandingMinor);
  const button = payUrl
    ? `<p>We request you to click on the link below and pay your outstanding balance.</p><p><a href="${esc(payUrl)}" style="background: orange;padding: 5px 10px;color: #fff;border-radius:5px;text-decoration:none;">Click Here &amp; Pay</a></p>`
    : `<p>Please contact us to pay your outstanding balance.</p>`;
  const html = `<p>Dear ${esc(order.customerName || "Customer")},</p>
<p>Hope you are well.</p>
<p>This is a gentle reminder regarding balance payment.</p>
<p>Please be informed that your order is now in stock and as there is a pending balance on your order we request you to please clear the outstanding at your earliest.</p>
<p><strong>Invoice Details</strong><br>
Order Date : ${ukDate(order.createdAt)}<br>
Invoice No : ${esc(orderNo)}<br>
Order Value : ${money(order.totalMinor)}<br>
Deposit Paid : ${money(paid)}<br>
<strong>Balance Outstanding : ${money(order.outstandingMinor)}</strong></p>
${button}
<p>Once the balance is cleared your order will be forwarded to our delivery department to plan &amp; book delivery day and time for your order.</p>
<p>Should you need any further details feel free to email us back or call us on ${esc(site.phone)}.</p>
<p><strong>Warm regards,</strong><br>Customer Service<br>${esc(site.name)}</p>
<p style="font-size:11px;">Note : This is a system generated email.<br>If you have already paid or arranged payment date please ignore this reminder.</p>`;
  return { subject: `Gentle Reminder: Balance Payment, ${orderNo}`, html };
}

/** Shopify's payment link for the order, or null (best effort). */
export async function fetchPayUrl(graphql, orderId) {
  try {
    const data = await run(graphql, `#graphql
      query PayLink($id: ID!) { order(id: $id) { paymentCollectionDetails { additionalPaymentCollectionUrl } } }`, { id: orderId });
    return data?.order?.paymentCollectionDetails?.additionalPaymentCollectionUrl ?? null;
  } catch (error) {
    console.error("Balance reminder: no pay link", error?.message ?? error);
    return null;
  }
}

/**
 * Queues the reminder for one order: customer, brand customer service copy, admin copy.
 * mode "auto" sends at most once every REPEAT_DAYS days per order; "manual" (the button) always sends.
 * @returns {Promise<{ok:true,queued:number,duplicate:boolean,payLink:boolean}|{ok:false,code:string}>}
 */
export async function queueBalanceReminder(db, { shop, orderId, graphql, config, actor, mode = "manual", now = new Date(), copyTo = copyRecipients() }) {
  if (!config.enabled) return { ok: false, code: "email_off" };
  if (!config.fromAddress) return { ok: false, code: "no_from_address" };
  const order = await db.order.findUnique({ where: { shop_orderId: { shop, orderId } } });
  if (!order) return { ok: false, code: "no_order" };
  if (!(order.outstandingMinor > 0)) return { ok: false, code: "no_balance" };
  if (!order.email?.trim()) return { ok: false, code: "no_customer_email" };
  await ensureSeeded(db, shop);
  const [siteRow, defaultSite, layout] = await Promise.all([
    db.emailSite.findUnique({ where: { shop_code: { shop, code: order.site ?? DEFAULT_SITE_CODE } } }),
    db.emailSite.findUnique({ where: { shop_code: { shop, code: DEFAULT_SITE_CODE } } }),
    db.emailTemplate.findUnique({ where: { shop_key: { shop, key: "layout" } } }),
  ]);
  const site = siteRow ?? defaultSite;
  const payUrl = await fetchPayUrl(graphql, orderId);
  const { subject, html: body } = reminderContent({ site, order, payUrl });
  const html = layout ? wrapInLayout({ layout, site, data: { customerName: order.customerName, customerEmail: order.email, orderNumber: order.name }, content: body }) : body;
  const slot = mode === "auto" ? `auto:${Math.floor(now.getTime() / (REPEAT_DAYS * 86400000))}` : `manual:${now.getTime()}`;
  const people = [
    { recipient: order.email.trim(), kind: "customer", subject },
    ...[...new Set([site.serviceEmail, ...copyTo].filter(Boolean).map((a) => a.toLowerCase()))].map((recipient) => ({ recipient, kind: "internal_copy", subject: `${subject} : ${order.email.trim()}` })),
  ];
  const res = await enqueueEmails(db, people.map((p) => ({
    shop, orderId, orderName: order.name, templateKey: "balance.reminder", templateVersion: 0, kind: p.kind, recipient: p.recipient,
    from: `${site.fromName} <${config.fromAddress}>`, replyTo: site.serviceEmail, subject: p.subject, html, status: "queued",
    actorId: actor?.id ?? null, actorName: actor?.name ?? "Daily job", dedupeKey: `balance:${orderId}:${slot}:${p.recipient.toLowerCase()}`,
  })));
  return { ok: true, queued: res.duplicate ? 0 : people.length, duplicate: res.duplicate, payLink: Boolean(payUrl) };
}

/** Orders chased by the automatic job: owing money, not cancelled, every counting line In Stock. */
export async function orderIdsToChase(db, shop) {
  const orders = await db.order.findMany({ where: { shop, cancelledAt: null, outstandingMinor: { gt: 0 } }, select: { orderId: true } });
  if (!orders.length) return [];
  const lines = await db.orderLine.findMany({ where: { shop, orderId: { in: orders.map((o) => o.orderId) } }, select: { orderId: true, lineStatusId: true } });
  const by = new Map();
  for (const l of lines) by.set(l.orderId, [...(by.get(l.orderId) ?? []), l.lineStatusId ?? null]);
  return orders.filter((o) => allInStock(by.get(o.orderId) ?? [])).map((o) => o.orderId);
}

/** The daily job for one shop. */
export async function runBalanceReminders(db, { shop, graphql, config, now = new Date() }) {
  const ids = await orderIdsToChase(db, shop);
  let queued = 0;
  let skipped = 0;
  for (const orderId of ids) {
    const r = await queueBalanceReminder(db, { shop, orderId, graphql, config, actor: null, mode: "auto", now });
    if (r.ok && r.queued > 0) queued += 1; else skipped += 1;
  }
  return { looked: ids.length, queued, skipped };
}
