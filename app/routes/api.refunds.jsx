import db from "../db.server";
import { permShop } from "../staff/home-shop";
import { scopedDb } from "../orders/scoped-db.server";
import { crossStoreGraphql } from "../orders/cross-store.server";
import { parseRefundListParams, readManualInput, readRefundAction } from "../orders/refund-list";
import { readMailConfig } from "../email/config.server";
import { readNoteStage, stageNoteFile } from "../orders/order-notes.server";
import { addManualRefund, attachFile, emailRefund, listRefunds, markRefunded, removeRefunds, setClaimable } from "../orders/refund-list.server";
import { authenticate } from "../shopify.server";
import { authenticateRefunds } from "../orders/order-scope.server";
import { refusal } from "../staff/permissions.server";
import { staffFromSession } from "../staff/staff.server";

const STATUS = { shopify: 502, email_off: 409, attachment_processing: 409, no_recipient: 422, no_order: 404, no_request: 404, already_refunded: 409, not_applicable: 422 };

// GET: one page of the accounts refund list. This loader also answers the browser's OPTIONS preflight.
export const loader = async ({ request }) => {
  const { admin, session, cors } = await authenticate.admin(request);
  return cors(Response.json(await listRefunds(await scopedDb(db, session.shop), session.shop, parseRefundListParams(new URL(request.url).searchParams), await crossStoreGraphql(db, session.shop, admin.graphql))));
};

// POST { action: "markRefunded", id, transactionId } | { action: "claimable", id, value } | { action: "remove", ids } | { action: "add", ...manual entry }.
// Verified staff only. Accounts refund in the payment provider; nothing here moves money.
export const action = async ({ request }) => {
  const { admin, session, cors } = await authenticateRefunds(request);
  const json = (body, status = 200) => cors(Response.json(body, { status }));
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const staff = staffFromSession(session);
  if (!staff) return json({ error: "staff_not_verified" }, 403);
  { const no = await refusal(db, permShop(session), staff, "refunds"); if (no) return json(no, 403); }

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "bad_request" }, 400);
  }
  const shop = session.shop;
  const done = (result) => (result.ok ? json(result) : json({ error: result.code, message: result.message }, STATUS[result.code] ?? 400));

  // Where the browser uploads the attachment to, before { action: "attach" }.
  if (body?.stage) {
    const file = readNoteStage(body.stage);
    if (file.error) return json({ error: file.error }, 400);
    const staged = await stageNoteFile(admin.graphql, file.value);
    return staged.ok ? json(staged) : json({ error: staged.error, message: staged.message }, 502);
  }

  if (body?.action === "add") {
    const read = readManualInput(body);
    if (read.error) return json({ error: read.error }, 400);
    return done(await addManualRefund(db, { shop, input: read.value, actor: staff }));
  }
  const read = readRefundAction(body);
  if (read.error) return json({ error: read.error }, 400);
  const a = read.value;
  if (a.action === "attach") return done(await attachFile(db, admin.graphql, { shop, id: a.id, file: a.file }));
  if (a.action === "email") return done(await emailRefund(db, admin.graphql, { shop, id: a.id, actor: staff, config: readMailConfig(process.env) }));
  if (a.action === "markRefunded") return done(await markRefunded(db, { shop, id: a.id, transactionId: a.transactionId, actor: staff }));
  if (a.action === "claimable") return done(await setClaimable(db, { shop, id: a.id, value: a.value }));
  return done(await removeRefunds(db, { shop, ids: a.ids, actor: staff }));
};
