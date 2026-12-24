import db from "../db.server";
import { scopedDb } from "../orders/scoped-db.server";
import { permShop } from "../staff/home-shop";
import { refusal } from "../staff/permissions.server";
import { staffFromSession } from "../staff/staff.server";
import { authenticate } from "../shopify.server";
import { readMailConfig } from "../email/config.server";
import { enqueueEmails } from "../email/outbox.server.js";
import { makeFiles, readPhotos, saveAttachments, stageTicketPhoto, ticketPhotos, withPhotoLinks } from "../support/ticket-photos.server";
import { gmailConfig } from "../support/gmail.server";
import { sendReply } from "../support/reply.server";
import { changeTicket, createSupplierTicket, getTicket, noteOpened, supplierTicketDraft } from "../support/tickets.server";

const json = (cors, body, status = 200) => cors(Response.json(body, { status }));

// GET: one ticket with its conversation, orders and history. GET ?supplier=1: what the Create supplier ticket form starts with.
export const loader = async ({ request, params }) => {
  const { admin, session, cors } = await authenticate.admin(request);
  if (new URL(request.url).searchParams.get("supplier")) {
    const draft = await supplierTicketDraft(db, session.shop, params.id, staffFromSession(session));
    return draft ? json(cors, draft) : json(cors, { error: "no_ticket" }, 404);
  }
  // Opening a ticket is written into its history (who and when), once per person per day.
  const exists = await db.supportTicket.findFirst({ where: { shop: session.shop, id: params.id }, select: { id: true } });
  if (exists) await noteOpened(db, session.shop, params.id, staffFromSession(session));
  const found = await getTicket(db, session.shop, params.id);
  return found ? json(cors, { ...found, photos: await ticketPhotos(db, admin?.graphql, session.shop, params.id) }) : json(cors, { error: "no_ticket" }, 404);
};

// POST { action: "status" | "department" | "owner" | "take" | "note" | "link" | "unlink", ... }: change the ticket.
export const action = async ({ request, params }) => {
  const { admin, session, cors } = await authenticate.admin(request);
  if (request.method !== "POST") return json(cors, { error: "method_not_allowed" }, 405);
  const staff = staffFromSession(session);
  if (!staff) return json(cors, { error: "staff_not_verified" }, 403);
  { const no = await refusal(db, permShop(session), staff, "support_reply"); if (no) return json(cors, no, 403); }
  let body;
  try { body = await request.json(); } catch { return json(cors, { error: "bad_request" }, 400); }
  if (body?.stage) {
    const done = await stageTicketPhoto(admin?.graphql, body.stage);
    return done.ok ? json(cors, done) : json(cors, { error: done.error, message: done.message }, done.error === "shopify" ? 502 : 400);
  }
  if (body?.reply) {
    // Answer the customer (or supplier) from the ticket's own mailbox. Staff only: the answer goes out under their name.
    const cfg = gmailConfig();
    if (!cfg.ok) return json(cors, { error: "gmail_not_configured" }, 503);
    const sent = await sendReply(await scopedDb(db, session.shop), cfg, readMailConfig(process.env), { shop: session.shop, ticketId: params.id, text: body.reply.text, actor: staff });
    return sent.ok ? json(cors, sent) : json(cors, { error: sent.error, message: sent.message }, sent.error === "no_ticket" ? 404 : sent.error === "gmail" ? 502 : sent.error === "bad_request" ? 400 : 409);
  }
  if (body?.supplierTicket) {
    // A supplier ticket needs photos (they are listed in the email to the supplier and kept on the ticket).
    const photos = readPhotos(body.supplierTicket.photos, { required: true });
    if (photos.error) return json(cors, { error: photos.error }, 400);
    let files;
    try { files = await makeFiles(admin?.graphql, photos.value, `Supplier ticket for ticket ${params.id}`); } catch (e) { return json(cors, { error: "shopify", message: e instanceof Error ? e.message : String(e) }, 502); }
    const sdb = await scopedDb(db, session.shop);
    const input = { ...body.supplierTicket, bodyText: withPhotoLinks(String(body.supplierTicket.bodyText ?? ""), files) };
    const made = await createSupplierTicket(sdb, enqueueEmails, { shop: session.shop, config: readMailConfig(process.env), parentId: params.id, input, actor: staff });
    if (made.ok) await saveAttachments(sdb, session.shop, made.id, files, staff);
    return made.ok ? json(cors, made) : json(cors, { error: made.error }, made.error === "no_ticket" ? 404 : 400);
  }
  const res = await changeTicket(await scopedDb(db, session.shop), session.shop, params.id, body ?? {}, staff);
  return res.ok ? json(cors, { ok: true }) : json(cors, { error: res.error }, res.error === "no_ticket" ? 404 : 400);
};
