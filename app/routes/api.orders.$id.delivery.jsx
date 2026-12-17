import { authenticateOrder } from "../orders/order-scope.server";
import db from "../db.server";
import { permShop } from "../staff/home-shop";
import { confirmLink, issueConfirmLink, writeOutcome } from "../delivery/delivery-confirm.server";
import { withMessage } from "../delivery/error-messages";
import { readMailConfig } from "../email/config.server";
import { queueOrderEmails } from "../email/queue-order-emails.server";
import { runEmailTick } from "../email/worker.server";
import { readBookingRequest } from "../delivery/delivery-rules";
import { bookDelivery, markPartner, orderDelivery, rescheduleDelivery } from "../delivery/delivery.server";
import { addRescheduleCharge } from "../orders/services.server";

import { refusal } from "../staff/permissions.server";
import { staffFromSession } from "../staff/staff.server";

const STATUS = { no_lines: 404, not_booked: 409, unknown_van: 422, unknown_driver: 422, unknown_slot: 422, duplicate: 409 };
// The old page asks staff no reason, but the email still has a Reason line.
const DEFAULT_REASON = "We need to rearrange your delivery";
const gid = (id) => `gid://shopify/Order/${id}`;

// GET: this order's delivery bookings, history, and the active driver, van and slot lists.
// POST { action: check | book | reschedule, lineIds, date, vanId, driverId, slotId, drop, amPm, allowDuplicate | reason, emailCustomer }.
// Booking and rescheduling need a verified staff member with the Book Delivery permission.
export const loader = async ({ request, params }) => {
  const { session, cors } = await authenticateOrder(request, params);
  return cors(Response.json(await orderDelivery(db, session.shop, gid(params.id))));
};

export const action = async ({ request, params }) => {
  const { session, admin, cors } = await authenticateOrder(request, params);
  const json = (body, status = 200) => cors(Response.json(withMessage(body), { status }));
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const staff = staffFromSession(session);
  if (!staff) return json({ error: "staff_not_verified" }, 403);
  { const no = await refusal(db, permShop(session), staff, "book_delivery"); if (no) return json(no, 403); }
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "bad_request" }, 400);
  }
  const read = readBookingRequest(body);
  if (read.error) return json({ error: read.error }, 400);
  const shop = session.shop;
  const orderId = gid(params.id);

  if (read.value.action === "reschedule") {
    const config = readMailConfig(process.env);
    const queueEmail = async ({ lineIds, reason }) => {
      const sent = await queueOrderEmails(db, { shop, orderId, request: { templateKey: "delivery.rescheduled", lineIds, extras: { reason: reason || DEFAULT_REASON } }, actor: staff, config });
      if (sent.ok) void runEmailTick({ db }).catch((e) => console.error("Email send pass failed", e?.message ?? e));
      return sent;
    };
    if (read.value.chargeMinor > 0) {
      // The charge goes on the Shopify order first, so a refused charge leaves the booking as it was.
      { const no = await refusal(db, permShop(session), staff, "delivery_charges"); if (no) return json(no, 403); }
      const booked = await db.deliveryBooking.count({ where: { shop, orderId, lineId: { in: read.value.lineIds } } });
      if (booked === 0) return json({ error: "not_booked" }, 409);
      try {
        await addRescheduleCharge(admin.graphql, { orderId, amountMinor: read.value.chargeMinor, note: `Reschedule charge agreed with the customer, added by ${staff.name}` });
      } catch (error) {
        console.error(`Reschedule charge ${orderId} failed at ${error?.stage ?? "?"}`, error?.message ?? error);
        return json({ error: "charge_failed" }, 422);
      }
    }
    const result = await rescheduleDelivery(db, { shop, orderId, request: read.value, actor: staff, queueEmail });
    if (!result.ok) return json({ error: result.code }, STATUS[result.code] ?? 400);
    // A rescheduled delivery is no longer confirmed or declined (the old page cleared it too), so the green C and its date go.
    await writeOutcome({ graphql: admin.graphql, orderId, lineIds: read.value.lineIds, outcome: null, actor: staff }).catch((e) => console.error(`Reschedule ${orderId}: delivery answer not cleared`, e?.message ?? e));
    return json(result);
  }

  if (read.value.action === "mark") {
    const marked = await markPartner(db, { shop, orderId, request: read.value, actor: staff });
    return marked.ok ? json(marked) : json({ error: marked.code }, STATUS[marked.code] ?? 400);
  }

  const config = readMailConfig(process.env);
  const bookingEmail = ({ lineIds, date, amPm, drop, partner }, link, preview = false) => {
    const shown = date.split("-").reverse().join("/");
    const slot = amPm === "ALL" ? "All Day" : amPm ?? "";
    const lineExtras = Object.fromEntries(lineIds.map((lineId) => [lineId, { deliveryDate: shown, slot, drop: drop === null ? "" : String(drop) }]));
    // A booking with FedEx gets the FedEx wording (the customer is asked which day suits, there is no confirm link); every other partner and our own vans keep the usual one.
    const templateKey = partner === "FedEx" ? "delivery.fedex_booked" : "delivery.booking_confirmation";
    return queueOrderEmails(db, { shop, orderId, request: { templateKey, lineIds, preview, extras: { deliveryDate: shown, confirmLink: link }, lineExtras }, actor: staff, config });
  };
  // BOOK & EMAIL first shows the email; nothing is booked or sent until staff press Send.
  if (body.preview === true && read.value.action === "book") {
    const shown = await bookingEmail(read.value, confirmLink(shop, "preview"), true);
    return shown.ok ? json({ ok: true, to: shown.to, subject: shown.subject, html: shown.html }) : json({ error: shown.code }, 422);
  }
  const queueEmail = async (booking) => {
    const sent = await bookingEmail(booking, booking.partner === "FedEx" ? "" : await issueConfirmLink(db, { shop, lineIds: booking.lineIds }));
    if (!sent.ok) return sent;
    // A skipped row (no email address on the order) is not an email sent.
    const customer = sent.rows.find((row) => row.kind === "customer");
    if (customer?.status === "skipped") return { ok: false, code: customer.error };
    void runEmailTick({ db }).catch((e) => console.error("Email send pass failed", e?.message ?? e));
    return sent;
  };
  const result = await bookDelivery(db, { shop, orderId, request: read.value, actor: staff, queueEmail });
  if (!result.ok) return json({ error: result.code, duplicates: result.duplicates }, STATUS[result.code] ?? 400);
  return json(result);
};
