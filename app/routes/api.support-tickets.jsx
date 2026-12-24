import db from "../db.server";
import { scopedDb } from "../orders/scoped-db.server";
import { permShop } from "../staff/home-shop";
import { can, refusal } from "../staff/permissions.server";
import { staffFromSession } from "../staff/staff.server";
import { authenticate } from "../shopify.server";
import { gmailConfig, pollShop } from "../support/gmail.server";
import { PHOTO_TOPICS, makeFiles, readPhotos, saveAttachments, stageTicketPhoto, topicLabel } from "../support/ticket-photos.server";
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
  const { admin, session, cors } = await authenticate.admin(request);
  if (request.method !== "POST") return json(cors, { error: "method_not_allowed" }, 405);
  const staff = staffFromSession(session);
  if (!staff) return json(cors, { error: "staff_not_verified" }, 403);
  { const no = await refusal(db, permShop(session), staff, "support_reply"); if (no) return json(cors, no, 403); }
  let body;
  try { body = await request.json(); } catch { return json(cors, { error: "bad_request" }, 400); }
  if (body?.stage) {
    // Where the browser uploads one photo for the ticket it is about to save.
    const done = await stageTicketPhoto(admin?.graphql, body.stage);
    return done.ok ? json(cors, done) : json(cors, { error: done.error, message: done.message }, done.error === "shopify" ? 502 : 400);
  }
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
  // A ticket about damage, a fault, a replacement or a missing or wrong item cannot be saved without photos.
  const topic = String(body?.topic ?? "");
  const photos = readPhotos(body?.photos, { required: PHOTO_TOPICS.includes(topic) });
  if (photos.error) return json(cors, { error: photos.error }, 400);
  let files = [];
  try { files = await makeFiles(admin?.graphql, photos.value, `Ticket: ${String(body?.subject ?? "").slice(0, 100)}`); } catch (e) { return json(cors, { error: "shopify", message: e instanceof Error ? e.message : String(e) }, 502); }
  const sdb = await scopedDb(db, session.shop);
  const res = await createManualTicket(sdb, session.shop, body ?? {}, staff);
  if (!res.ok) return json(cors, { error: res.error }, 400);
  if (res.ticketId) {
    if (files.length) await saveAttachments(sdb, session.shop, res.ticketId, files, staff);
    if (topicLabel(topic)) await sdb.supportEvent.create({ data: { shop: session.shop, ticketId: res.ticketId, actorName: staff.name, kind: "topic", detail: `${topicLabel(topic)}${files.length ? `, ${files.length} photo${files.length === 1 ? "" : "s"}` : ""}` } });
  }
  return json(cors, res);
};
