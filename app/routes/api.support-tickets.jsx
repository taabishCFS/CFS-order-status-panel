import db from "../db.server";
import { scopedDb } from "../orders/scoped-db.server";
import { permShop } from "../staff/home-shop";
import { can, refusal } from "../staff/permissions.server";
import { staffFromSession } from "../staff/staff.server";
import { authenticate } from "../shopify.server";
import { gmailConfig, pollShop } from "../support/gmail.server";
import { bulkAssign, bulkNotTicket, createManualTicket, listTickets, parseTicketParams } from "../support/tickets.server";

const json = (cors, body, status = 200) => cors(Response.json(body, { status }));

// GET: one page of tickets with the tab counts (everyone signed in can read, like the other lists). Also answers the OPTIONS preflight.
export const loader = async ({ request }) => {
  const { session, cors } = await authenticate.admin(request);
  const staff = staffFromSession(session);
  const manager = staff ? await can(db, permShop(session), staff, "support_manage") : false;
  const res = await listTickets(db, session.shop, parseTicketParams(new URL(request.url).searchParams), staff, { manager });
  return res.error ? json(cors, res, 403) : json(cors, res);
};

// POST { mailboxId, customerEmail, customerName, subject, bodyText }: log an enquiry by hand (a phone call, a website form). POST { bulkAssign: { ids, staffId } }: give several tickets to one person.
export const action = async ({ request }) => {
  const { session, cors } = await authenticate.admin(request);
  if (request.method !== "POST") return json(cors, { error: "method_not_allowed" }, 405);
  const staff = staffFromSession(session);
  if (!staff) return json(cors, { error: "staff_not_verified" }, 403);
  { const no = await refusal(db, permShop(session), staff, "support_reply"); if (no) return json(cors, no, 403); }
  let body;
  try { body = await request.json(); } catch { return json(cors, { error: "bad_request" }, 400); }
  if (body?.checkMail) {
    // Refresh on the tickets page: read the connected mailboxes now instead of waiting for the timer.
    const cfg = gmailConfig();
    if (!cfg.ok) return json(cors, { ok: true, configured: false, read: 0, created: 0, problems: [] });
    const results = await pollShop(await scopedDb(db, session.shop), cfg, session.shop);
    return json(cors, { ok: true, configured: true, mailboxes: results.length, read: results.reduce((n, r) => n + (r.read ?? 0), 0), created: results.reduce((n, r) => n + (r.created ?? 0), 0), problems: results.filter((r) => !r.ok).map((r) => `${r.address}: ${r.message ?? r.error}`) });
  }
  if (body?.notTicket) {
    const done = await bulkNotTicket(await scopedDb(db, session.shop), session.shop, body.notTicket.ids, staff);
    return done.ok ? json(cors, done) : json(cors, { error: done.error }, 400);
  }
  if (body?.bulkAssign) {
    const done = await bulkAssign(await scopedDb(db, session.shop), session.shop, body.bulkAssign.ids, body.bulkAssign.staffId, staff);
    return done.ok ? json(cors, done) : json(cors, { error: done.error }, 400);
  }
  const res = await createManualTicket(await scopedDb(db, session.shop), session.shop, body ?? {}, staff);
  return res.ok ? json(cors, res) : json(cors, { error: res.error }, 400);
};
