import { authenticateRows } from "../orders/order-scope.server";
import db from "../db.server";
import { permShop } from "../staff/home-shop";
import { DELIVERY_BOOKED_NOTE_STATUS_IDS, orderAllowsNote } from "../orders/documents";
import { loadDocument, logDeliveryNote } from "../orders/documents.server";
import { signExportLink } from "../orders/export-link.server";
import { authenticate } from "../shopify.server";
import { refusal } from "../staff/permissions.server";
import { staffFromSession } from "../staff/staff.server";

const MAX_ORDERS = 50;
const LINE = /^gid:\/\/shopify\/LineItem\/\d{1,20}$/;
const ORDER = /^gid:\/\/shopify\/Order\/(\d{1,20})$/;

// POST { lineIds }: delivery notes for the ticked lines, ONE SHEET PER TICKED LINE (as the legacy Print Delivery Notes), in one printable page.
// Lines the rules refuse (balance owed, 50% or 75% refund on the order, or a status that does not go on a note) are skipped and named in the answer; each order printed is logged once.
// Answers { url, printed (sheets), skipped: [{ order, reason }] }. Verified staff with the Print delivery notes permission.
// This action also answers the browser's OPTIONS preflight through the loader.
export const loader = async ({ request }) => {
  const { cors } = await authenticate.admin(request);
  return cors(Response.json({ error: "method_not_allowed" }, { status: 405 }));
};

export const action = async ({ request }) => {
  const { session, admin, cors } = await authenticateRows(request);
  const json = (body, status = 200) => cors(Response.json(body, { status }));
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const staff = staffFromSession(session);
  if (!staff) return json({ error: "staff_not_verified" }, 403);
  { const no = await refusal(db, permShop(session), staff, "delivery_notes"); if (no) return json(no, 403); }
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "bad_request" }, 400);
  }
  const lineIds = Array.isArray(body?.lineIds) ? [...new Set(body.lineIds.filter((l) => typeof l === "string" && LINE.test(l)))].slice(0, 200) : [];
  if (lineIds.length === 0) return json({ error: "nothing_selected" }, 400);

  const rows = await db.orderLine.findMany({ where: { shop: session.shop, lineId: { in: lineIds } }, select: { orderId: true, lineId: true } });
  const byLine = new Map(rows.map((r) => [r.lineId, r.orderId]));
  const ticked = lineIds.filter((l) => byLine.has(l) && ORDER.test(byLine.get(l)));
  if (ticked.length === 0) return json({ error: "nothing_selected" }, 400);
  const orderIds = [...new Set(ticked.map((l) => byLine.get(l)))];
  if (orderIds.length > MAX_ORDERS) return json({ error: "too_many", message: `Select at most ${MAX_ORDERS} orders at a time (you picked ${orderIds.length}).` }, 422);

  const printable = []; // { orderId, number, lineNumber }
  const skipped = [];
  try {
    const docs = new Map();
    for (const orderId of orderIds) docs.set(orderId, await loadDocument(admin.graphql, db, { shop: session.shop, orderId }));
    for (const lineId of ticked) {
      const orderId = byLine.get(lineId);
      const found = docs.get(orderId);
      const number = ORDER.exec(orderId)[1];
      if (!found) { skipped.push({ order: number, reason: "Order not found." }); continue; }
      const allowed = orderAllowsNote(found.doc);
      const line = found.doc.lines.find((l) => l.id === lineId);
      if (!allowed.ok) { if (!skipped.some((s) => s.order === found.doc.name)) skipped.push({ order: found.doc.name, reason: allowed.reason }); continue; }
      if (!line || !DELIVERY_BOOKED_NOTE_STATUS_IDS.includes(line.statusId)) { skipped.push({ order: found.doc.name, reason: `${line?.title ?? "A ticked line"} is not in a status that goes on a delivery note.` }); continue; }
      printable.push({ orderId, number, lineNumber: /(\d+)$/.exec(lineId)[1] });
    }
  } catch (error) {
    console.error("Delivery notes failed", error?.message ?? error);
    return json({ error: "shopify_unavailable", message: "Shopify could not be read just now. Try again shortly." }, 502);
  }
  if (printable.length === 0) return json({ error: "none_allowed", message: "No delivery note can be printed for the selected lines.", skipped }, 422);

  for (const orderId of new Set(printable.map((p) => p.orderId))) await logDeliveryNote(db, { shop: session.shop, orderId, staff });
  const query = new URLSearchParams({ lines: printable.map((p) => `${p.number}-${p.lineNumber}`).join(",") });
  const token = signExportLink({ shop: session.shop, kind: "doc-delivery-notes", query: query.toString() }, process.env.SHOPIFY_API_SECRET);
  const base = (process.env.SHOPIFY_APP_URL ?? "").replace(/\/$/, "");
  return json({ url: `${base}/exports/document?t=${encodeURIComponent(token)}`, printed: printable.length, skipped });
};
