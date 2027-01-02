import db from "../db.server";
import { pollStockMail } from "../stock/stock-imap.server";
import { autoApplyStock } from "../stock/stock-auto.server";
import { fetchSettings, requestFetch, saveFetchSwitch } from "../stock/stock-fetch.server";
import { backfillStatus, startBackfillJob } from "../stock/backfill-job.server";
import { backfillStockMail, gmailConfig } from "../support/gmail.server";
import { addMailbox, addUploadedFile, assignFile, ignoreFile, listInbox, loadMailSettings, loadOldToolMappings, openFile, removeMailbox, saveMailAuto, saveMailSwitch, saveMailWords, saveSupplierMailRules } from "../stock/stock-mail.server";
import { permShop } from "../staff/home-shop";
import { authenticate, unauthenticated } from "../shopify.server";
import { refusal } from "../staff/permissions.server";
import { staffFromSession } from "../staff/staff.server";

const json = (cors, body, status = 200) => cors(Response.json(body, { status }));

// GET: the switch, the stock mailboxes, the files that arrived and the suppliers. This loader also answers the browser's OPTIONS preflight.
export const loader = async ({ request }) => {
  const { session, cors } = await authenticate.admin(request);
  // ?status=1: only the earlier-mail search's progress (the page asks for this every few seconds while it runs)
  if (new URL(request.url).searchParams.get("status")) return json(cors, { backfill: backfillStatus(session.shop) });
  const [settings, inbox, fetch] = await Promise.all([loadMailSettings(db, session.shop), listInbox(db, session.shop), fetchSettings(db, session.shop)]);
  return json(cors, { ...settings, ...inbox, fetch, backfill: backfillStatus(session.shop) });
};

// POST { switch: { on } } | { words: "stock, inventory" } | { mailbox: { address, password, host } } | { removeMailbox: id } | { assign: { fileId, supplierId, addSender } } | { ignore: fileId }
//    | { rules: { supplierId, senders, subject, special, mapping } } | { loadOld: true } | { open: { fileId, mapping } } | { poll: true } | { backfill: { days } }.
// Verified staff with the "stock" permission only.
export const action = async ({ request }) => {
  const { session, cors } = await authenticate.admin(request);
  if (request.method !== "POST") return json(cors, { error: "method_not_allowed" }, 405);
  const staff = staffFromSession(session);
  if (!staff) return json(cors, { error: "staff_not_verified" }, 403);
  { const no = await refusal(db, permShop(session), staff, "stock"); if (no) return json(cors, no, 403); }
  let body;
  try { body = await request.json(); } catch { return json(cors, { error: "bad_request" }, 400); }
  const shop = session.shop;
  const reply = (done) => (done.ok ? json(cors, done) : json(cors, { error: done.error, message: done.message }, done.error === "not_found" ? 404 : 400));
  if (body?.switch) return reply(await saveMailSwitch(db, shop, body.switch.on, staff));
  if (body?.upload) return reply(await addUploadedFile(db, shop, { supplierId: body.upload.supplierId, filename: body.upload.filename, content: Buffer.from(String(body.upload.base64 ?? ""), "base64") }, staff));
  if (body?.fetchSwitch) return reply(await saveFetchSwitch(db, shop, body.fetchSwitch.on, staff));
  if (body?.fetchNow) return reply(await requestFetch(db, shop, body.fetchNow));
  if (body?.runAuto) return json(cors, { ok: true, ...(await autoApplyStock(db, shop, { getAdmin: async (s) => (await unauthenticated.admin(s)).admin })) });
  if (body?.auto) return reply(await saveMailAuto(db, shop, body.auto, staff));
  if (body && "words" in body) return reply(await saveMailWords(db, shop, body.words, staff));
  if (body?.mailbox) return reply(await addMailbox(db, shop, body.mailbox));
  if (body?.removeMailbox) return reply(await removeMailbox(db, shop, body.removeMailbox));
  if (body?.assign) return reply(await assignFile(db, shop, body.assign.fileId, body.assign.supplierId, { addSender: body.assign.addSender !== false }));
  if (body?.ignore) return reply(await ignoreFile(db, shop, body.ignore));
  if (body?.rules) return reply(await saveSupplierMailRules(db, shop, body.rules.supplierId, body.rules));
  if (body?.loadOld) return reply(await loadOldToolMappings(db, shop));
  if (body?.open) {
    const done = await openFile(db, shop, body.open.fileId, body.open.mapping);
    if (!done.ok) return reply(done);
    const { stockRows, ...rest } = done; // the rows themselves stay on the server; the page sees the counts, the headings and a sample
    void stockRows;
    return json(cors, rest);
  }
  if (body?.backfill) {
    const cfg = gmailConfig();
    if (!cfg.ok) return json(cors, { error: "not_configured", message: "Gmail is not set up on the server, so the mailboxes cannot be searched." }, 400);
    const started = startBackfillJob(shop, (onProgress) => backfillStockMail(db, cfg, shop, { days: body.backfill.days, onProgress }));
    return json(cors, { ok: true, ...started });
  }
  if (body?.poll) {
    const done = await pollStockMail(db, shop);
    const auto = await autoApplyStock(db, shop, { getAdmin: async (s) => (await unauthenticated.admin(s)).admin });
    return json(cors, { ...done, auto });
  }
  return json(cors, { error: "bad_request" }, 400);
};
