import db from "../db.server";
import { scopedDb } from "../orders/scoped-db.server";
import { permShop } from "../staff/home-shop";
import { refusal } from "../staff/permissions.server";
import { staffFromSession } from "../staff/staff.server";
import { authenticate } from "../shopify.server";
import { createManualTicket, listTickets, parseTicketParams } from "../support/tickets.server";

const json = (cors, body, status = 200) => cors(Response.json(body, { status }));

// GET: one page of tickets with the tab counts (everyone signed in can read, like the other lists). Also answers the OPTIONS preflight.
export const loader = async ({ request }) => {
  const { session, cors } = await authenticate.admin(request);
  const staff = staffFromSession(session);
  return json(cors, await listTickets(db, session.shop, parseTicketParams(new URL(request.url).searchParams), staff));
};

// POST { mailboxId, customerEmail, customerName, subject, bodyText }: log an enquiry by hand (a phone call, a website form).
export const action = async ({ request }) => {
  const { session, cors } = await authenticate.admin(request);
  if (request.method !== "POST") return json(cors, { error: "method_not_allowed" }, 405);
  const staff = staffFromSession(session);
  if (!staff) return json(cors, { error: "staff_not_verified" }, 403);
  { const no = await refusal(db, permShop(session), staff, "support_reply"); if (no) return json(cors, no, 403); }
  let body;
  try { body = await request.json(); } catch { return json(cors, { error: "bad_request" }, 400); }
  const res = await createManualTicket(await scopedDb(db, session.shop), session.shop, body ?? {}, staff);
  return res.ok ? json(cors, res) : json(cors, { error: res.error }, 400);
};
