import { authenticateOrder } from "../orders/order-scope.server";
import db from "../db.server";
import { permShop } from "../staff/home-shop";
import { createReplacement, replacementDraft } from "../orders/replacement-order.server";
import { refusal } from "../staff/permissions.server";
import { staffFromSession } from "../staff/staff.server";

const ID = /^\d{1,20}$/;
const STATUS = { no_order: 404, shopify: 502 };

// GET: the order's items that can be replaced and the number the replacement will show. Also answers the OPTIONS preflight.
export const loader = async ({ request, params }) => {
  const { session, cors } = await authenticateOrder(request, params);
  if (!ID.test(params.id ?? "")) return cors(Response.json({ error: "bad_request" }, { status: 400 }));
  const draft = await replacementDraft(db, session.shop, `gid://shopify/Order/${params.id}`);
  return cors(draft ? Response.json(draft) : Response.json({ error: "no_order" }, { status: 404 }));
};

// POST { lineIds, quantities?, reason, type, reasonType, damagedBy?, expectedDate, ticketId? }: create the replacement order. Verified staff only,
// and only for an order of the store the staff member is signed in to (the other stores here are read-only).
export const action = async ({ request, params }) => {
  const { admin, session, cors } = await authenticateOrder(request, params);
  const json = (body, status = 200) => cors(Response.json(body, { status }));
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const staff = staffFromSession(session);
  if (!staff) return json({ error: "staff_not_verified" }, 403);
  { const no = await refusal(db, permShop(session), staff, "edit_orders"); if (no) return json(no, 403); }
  if (!ID.test(params.id ?? "")) return json({ error: "bad_request" }, 400);
  if (permShop(session) !== session.shop) return json({ error: "other_store" }, 409);
  let body;
  try { body = await request.json(); } catch { return json({ error: "bad_request" }, 400); }
  try {
    const done = await createReplacement(db, { shop: session.shop, graphql: admin.graphql, orderId: `gid://shopify/Order/${params.id}`, input: body, actor: { id: staff.id, name: staff.name, source: "staff-member" } });
    return done.ok ? json(done) : json({ error: done.error, message: done.message }, STATUS[done.error] ?? 400);
  } catch (e) {
    return json({ error: "shopify", message: e instanceof Error ? e.message : String(e) }, 502);
  }
};
