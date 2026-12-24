import { authenticateOrder } from "../orders/order-scope.server";
import db from "../db.server";
import { readMailConfig } from "../email/config.server";
import { runEmailTick } from "../email/worker.server";
import { stateInDb } from "../orders/order-state.server";
import { stageTicketPhoto } from "../support/ticket-photos.server";
import { unauthenticated } from "../shopify.server";
import { permShop } from "../staff/home-shop";
import { createReplacement, replacementDraft } from "../orders/replacement-order.server";
import { refusal } from "../staff/permissions.server";
import { staffFromSession } from "../staff/staff.server";

const ID = /^\d{1,20}$/;
const STATUS = { no_order: 404, shopify: 502 };

// Where the replacement is made: the order's own store, or the hub when the order belongs to a linked sister store (that store is read-only here).
async function targetFor(session, admin, withGraphql) {
  if (!(await stateInDb(db, session.shop))) return { shop: session.shop, graphql: admin.graphql };
  const hub = await db.store.findFirst({ where: { isHub: true }, select: { shop: true } });
  if (!hub) return { shop: session.shop, graphql: admin.graphql };
  return { shop: hub.shop, graphql: withGraphql ? (await unauthenticated.admin(hub.shop)).admin.graphql : null };
}

// GET: the order's items that can be replaced and the number the replacement will show. Also answers the OPTIONS preflight.
export const loader = async ({ request, params }) => {
  const { admin, session, cors } = await authenticateOrder(request, params);
  if (!ID.test(params.id ?? "")) return cors(Response.json({ error: "bad_request" }, { status: 400 }));
  const draft = await replacementDraft(db, session.shop, `gid://shopify/Order/${params.id}`, (await targetFor(session, admin, false)).shop);
  return cors(draft ? Response.json(draft) : Response.json({ error: "no_order" }, { status: 404 }));
};

// POST { lineIds, quantities?, reason, type, reasonType, damagedBy?, expectedDate, photos: [{ resourceUrl, filename }], emailSupplier?, ticketId? }: create the replacement order.
// POST { stage: { filename, mimeType, size } }: where to upload one photo. Verified staff only. An order of a sister store gets its replacement in the hub store.
export const action = async ({ request, params }) => {
  const { admin, session, cors } = await authenticateOrder(request, params);
  const json = (body, status = 200) => cors(Response.json(body, { status }));
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const staff = staffFromSession(session);
  if (!staff) return json({ error: "staff_not_verified" }, 403);
  { const no = await refusal(db, permShop(session), staff, "edit_orders"); if (no) return json(no, 403); }
  if (!ID.test(params.id ?? "")) return json({ error: "bad_request" }, 400);
  let body;
  try { body = await request.json(); } catch { return json({ error: "bad_request" }, 400); }
  try {
    const target = await targetFor(session, admin, true);
    if (target.shop !== permShop(session)) return json({ error: "other_store" }, 409);
    if (body?.stage) {
      const staged = await stageTicketPhoto(target.graphql, body.stage);
      return staged.ok ? json(staged) : json({ error: staged.error, message: staged.message }, staged.error === "shopify" ? 502 : 400);
    }
    // The supplier order form is only emailed for staff who may Process Order.
    const mayEmail = !(await refusal(db, permShop(session), staff, "process_order"));
    const config = readMailConfig(process.env);
    const done = await createReplacement(db, { shop: session.shop, graphql: admin.graphql, orderId: `gid://shopify/Order/${params.id}`, input: body, actor: { id: staff.id, name: staff.name, source: "staff-member" }, target, email: mayEmail ? { config } : null });
    if (done.ok && done.supplierEmail?.emails > 0) void runEmailTick({ db }).catch((error) => console.error("Email send pass failed", error?.message ?? error));
    return done.ok ? json(done) : json({ error: done.error, message: done.message }, STATUS[done.error] ?? 400);
  } catch (e) {
    return json({ error: "shopify", message: e instanceof Error ? e.message : String(e) }, 502);
  }
};
