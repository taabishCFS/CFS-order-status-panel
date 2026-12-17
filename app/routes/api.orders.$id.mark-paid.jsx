import { authenticateOrder } from "../orders/order-scope.server";
import db from "../db.server";
import { permShop } from "../staff/home-shop";
import { fetchOrder } from "../orders/fetch-order.server";
import { mapOrder } from "../orders/map-order";
import { markBalancePaid } from "../orders/mark-paid.server";
import { upsertOrder } from "../orders/mirror.server";

import { refusal } from "../staff/permissions.server";
import { staffFromSession } from "../staff/staff.server";

const ID = /^\d{1,20}$/;
const STATUS = { no_order: 404, no_balance: 409, cannot: 409, shopify: 502 };

// POST: mark this order's balance paid in Shopify (the old "Mark Balance Paid"), then refresh the app's copy. Staff with the "Mark balance paid" permission only.
export const action = async ({ request, params }) => {
  const { session, admin, cors } = await authenticateOrder(request, params);
  const json = (body, status = 200) => cors(Response.json(body, { status }));
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (!ID.test(params.id ?? "")) return json({ error: "bad_request" }, 400);
  const staff = staffFromSession(session);
  if (!staff) return json({ error: "staff_not_verified" }, 403);
  { const no = await refusal(db, permShop(session), staff, "mark_balance_paid"); if (no) return json(no, 403); }
  const orderId = `gid://shopify/Order/${params.id}`;
  try {
    const done = await markBalancePaid(admin.graphql, orderId);
    if (!done.ok) return json({ error: done.code, message: done.message }, STATUS[done.code] ?? 400);
    const order = await fetchOrder(admin.graphql, orderId);
    if (order) await upsertOrder(db, mapOrder(session.shop, order));
    return json({ ok: true });
  } catch (e) {
    return json({ error: "shopify", message: e instanceof Error ? e.message : String(e) }, 502);
  }
};
