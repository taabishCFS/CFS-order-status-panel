// The customer's "Choose Your Delivery Date" page for FedEx orders (legacy tntOrderSchedule.php + tntOrderScheduleAction.php).
// The link is signed for one order. It works while that order has FedEx-status lines whose customer has not chosen a date yet.
import { createHmac, timingSafeEqual } from "node:crypto";
import { dmy, longDate } from "./delivery-confirm.server.js";

export const FEDEX_STATUS = 38;
export const DATE_PATH = "/apps/cfs-delivery/delivery-date";
const PARTNER = "FedEx";
export const CHOSEN = "customer_scheduled";
const BY = "By Customer";
const CHOICES = 130; // weekdays offered, about six months

const sign = (shop, orderId, secret) => createHmac("sha256", secret).update(`delivery-date|${shop}|${orderId}`).digest("hex").slice(0, 48);

export function scheduleLink(shop, orderId, { secret = process.env.SHOPIFY_API_SECRET, path = DATE_PATH } = {}) {
  if (!secret) return "";
  return `https://${shop}${path}?t=${Buffer.from(orderId).toString("base64url")}.${sign(shop, orderId, secret)}`;
}

export function readToken(shop, token, secret = process.env.SHOPIFY_API_SECRET) {
  const [id, mac] = String(token ?? "").split(".");
  if (!secret || !id || !mac) return null;
  const orderId = Buffer.from(id, "base64url").toString("utf8");
  const want = Buffer.from(sign(shop, orderId, secret));
  const got = Buffer.from(mac);
  return got.length === want.length && timingSafeEqual(got, want) ? orderId : null;
}

/** The dates on offer, as the old page: weekdays only, the first one 2 days ahead Mon-Wed, 4 on Thursday and 5 Fri-Sun. */
export function dateChoices(now = new Date()) {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(now);
  const day = new Date(`${today}T12:00:00Z`);
  const ahead = { 0: 5, 1: 2, 2: 2, 3: 2, 4: 4, 5: 5, 6: 5 }[day.getUTCDay()];
  day.setUTCDate(day.getUTCDate() + ahead);
  const choices = [];
  while (choices.length < CHOICES) {
    if (day.getUTCDay() !== 0 && day.getUTCDay() !== 6) choices.push(day.toISOString().slice(0, 10));
    day.setUTCDate(day.getUTCDate() + 1);
  }
  return choices;
}

async function openLines(db, shop, orderId) {
  const order = await db.order.findUnique({ where: { shop_orderId: { shop, orderId } } });
  if (!order || order.cancelledAt) return { order: null, lines: [] };
  const lines = (await db.orderLine.findMany({ where: { shop, orderId, lineStatusId: FEDEX_STATUS } })).filter((l) => l.quantity > 0);
  if (lines.length === 0) return { order, lines };
  const done = await db.deliveryHistory.findMany({ where: { shop, orderId, action: CHOSEN }, select: { lineId: true } });
  const chosen = new Set(done.map((h) => h.lineId));
  return { order, lines: lines.filter((l) => !chosen.has(l.lineId)) };
}

/** { state: "invalid" } or { state: "open", order: { name }, choices: [{ value, label }] }. */
export async function loadDatePage(db, { shop, token, now = new Date() }) {
  const orderId = readToken(shop, token);
  if (!orderId) return { state: "invalid" };
  const { order, lines } = await openLines(db, shop, orderId);
  if (lines.length === 0) return { state: "invalid" };
  return { state: "open", order: { name: order.name }, choices: dateChoices(now).map((value) => ({ value, label: longDate(value) })) };
}

/**
 * Saves the date as the customer requested date of the open lines (marked FedEx) and sends the confirmation (queue({ orderId, lineIds, date })).
 * Returns { ok: true, date, order } or { ok: false, code: "invalid" | "bad_date" }.
 */
export async function chooseDate(db, { shop, token, date, queue, now = new Date() }) {
  const orderId = readToken(shop, token);
  if (!orderId) return { ok: false, code: "invalid" };
  const { order, lines } = await openLines(db, shop, orderId);
  if (lines.length === 0) return { ok: false, code: "invalid" };
  if (!dateChoices(now).includes(date)) return { ok: false, code: "bad_date" };
  // Like the old system, the choice is only the customer's requested date: the delivery date stays empty until staff book it.
  for (const l of lines) {
    await db.deliveryBooking.upsert({ where: { shop_lineId: { shop, lineId: l.lineId } }, update: {}, create: { shop, orderId, lineId: l.lineId, partner: PARTNER, bookedByName: BY } });
    await db.deliveryHistory.create({ data: { shop, orderId, lineId: l.lineId, action: CHOSEN, partner: PARTNER, date, reason: `Customer requested ${dmy(date)}`, actorName: BY } });
  }
  if (queue) await queue({ orderId, lineIds: lines.map((l) => l.lineId), date: dmy(date) });
  return { ok: true, date, order: { name: order.name } };
}

/** lineId -> the date the customer asked for, from delivery history rows. */
export function requestedDates(history) {
  const rows = history.filter((h) => h.action === CHOSEN).sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
  return new Map(rows.map((h) => [h.lineId, h.date]));
}
