import db from "../db.server";
import { scopedDb } from "../orders/scoped-db.server";
import { permShop } from "../staff/home-shop";
import { refusal } from "../staff/permissions.server";
import { staffFromSession } from "../staff/staff.server";
import { authenticate } from "../shopify.server";
import { changeTicket, getTicket } from "../support/tickets.server";

const json = (cors, body, status = 200) => cors(Response.json(body, { status }));

// GET: one ticket with its conversation, orders and history.
export const loader = async ({ request, params }) => {
  const { session, cors } = await authenticate.admin(request);
  const found = await getTicket(db, session.shop, params.id);
  return found ? json(cors, found) : json(cors, { error: "no_ticket" }, 404);
};

// POST { action: "status" | "department" | "owner" | "take" | "note" | "link" | "unlink", ... }: change the ticket.
export const action = async ({ request, params }) => {
  const { session, cors } = await authenticate.admin(request);
  if (request.method !== "POST") return json(cors, { error: "method_not_allowed" }, 405);
  const staff = staffFromSession(session);
  if (!staff) return json(cors, { error: "staff_not_verified" }, 403);
  { const no = await refusal(db, permShop(session), staff, "support_reply"); if (no) return json(cors, no, 403); }
  let body;
  try { body = await request.json(); } catch { return json(cors, { error: "bad_request" }, 400); }
  const res = await changeTicket(await scopedDb(db, session.shop), session.shop, params.id, body ?? {}, staff);
  return res.ok ? json(cors, { ok: true }) : json(cors, { error: res.error }, res.error === "no_ticket" ? 404 : 400);
};
