import { authenticateOrder } from "../orders/order-scope.server";
import db from "../db.server";
import { permShop } from "../staff/home-shop";
import { readMailConfig } from "../email/config.server";
import { composeDraft, readCompose, sendComposed } from "../email/compose.server";
import { runEmailTick } from "../email/worker.server";

import { refusal } from "../staff/permissions.server";
import { staffFromSession } from "../staff/staff.server";

const ID = /^\d{1,20}$/;
const STATUS = { no_order: 404, unknown_template: 422, email_off: 409, bad_request: 400, no_subject: 400, subject_too_long: 400, no_message: 400 };

// GET ?template=<key>: the starting message for the Email box (blank template = a plain greeting). Also answers the browser's OPTIONS preflight.
export const loader = async ({ request, params }) => {
  const { session, cors } = await authenticateOrder(request, params);
  const json = (body, status = 200) => cors(Response.json(body, { status }));
  if (!ID.test(params.id ?? "")) return json({ error: "bad_request" }, 400);
  const staff = staffFromSession(session);
  if (!staff) return json({ error: "staff_not_verified" }, 403);
  const template = new URL(request.url).searchParams.get("template") || null;
  const draft = await composeDraft(db, session.shop, `gid://shopify/Order/${params.id}`, template, staff);
  return draft.ok ? json(draft) : json({ error: draft.code }, STATUS[draft.code] ?? 400);
};

// POST { subject, html, idempotencyKey }: email the message to the customer. Staff who may email customers only.
export const action = async ({ request, params }) => {
  const { session, cors } = await authenticateOrder(request, params);
  const json = (body, status = 200) => cors(Response.json(body, { status }));
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (!ID.test(params.id ?? "")) return json({ error: "bad_request" }, 400);
  const staff = staffFromSession(session);
  if (!staff) return json({ error: "staff_not_verified" }, 403);
  { const no = await refusal(db, permShop(session), staff, "edit_orders"); if (no) return json(no, 403); }
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "bad_request" }, 400);
  }
  const read = readCompose(body);
  if (read.error) return json({ error: read.error }, STATUS[read.error] ?? 400);
  const done = await sendComposed(db, { shop: session.shop, orderId: `gid://shopify/Order/${params.id}`, ...read.value, actor: staff, config: readMailConfig(process.env) });
  if (!done.ok) return json({ error: done.code }, STATUS[done.code] ?? 400);
  // Send now rather than waiting for the next worker pass. A failure here is recorded on the rows.
  void runEmailTick({ db }).catch((error) => console.error("Email send pass failed", error?.message ?? error));
  return json({ ok: true, duplicate: done.duplicate, rows: done.rows.map((r) => ({ id: r.id, kind: r.kind, recipient: r.recipient, subject: r.subject, status: r.status, error: r.error })) });
};
