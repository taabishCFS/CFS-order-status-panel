import { authenticateRows } from "../orders/order-scope.server";
import db from "../db.server";
import { permShop } from "../staff/home-shop";
import { runAutoAllocation } from "../orders/auto-allocate.server.js";
import { isAutoShop } from "../orders/auto-shops.js";
import { authenticate } from "../shopify.server";
import { refusal } from "../staff/permissions.server";
import { staffFromSession } from "../staff/staff.server";

export const loader = async ({ request }) => {
  const { cors } = await authenticate.admin(request);
  return cors(Response.json({ error: "method_not_allowed" }, { status: 405 }));
};

// POST { orderIds }: right after Process Order, give those orders their free or container stock now (the old system did it at once),
// instead of waiting for the 30-minute timer. Only for shops named in AUTO_ALLOCATE_SHOPS. If the timer is running at that moment
// this does nothing and the timer picks the orders up.
export const action = async ({ request }) => {
  const { session, admin, cors } = await authenticateRows(request);
  const json = (body, status = 200) => cors(Response.json(body, { status }));
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const staff = staffFromSession(session);
  if (!staff) return json({ error: "staff_not_verified" }, 403);
  { const no = await refusal(db, permShop(session), staff, "process_order"); if (no) return json(no, 403); }
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "bad_request" }, 400);
  }
  const orderIds = Array.isArray(body?.orderIds) ? [...new Set(body.orderIds.filter((x) => typeof x === "string" && x))].slice(0, 200) : [];
  if (orderIds.length === 0) return json({ error: "bad_request" }, 400);
  if (!isAutoShop(session.shop)) return json({ ok: true, skipped: "automatic allocation is off" });
  const result = await runAutoAllocation(db, { shop: session.shop, graphql: admin.graphql, orderIds });
  if (result.skipped) return json({ ok: true, skipped: result.skipped });
  const lines = result.jobs.flatMap((j) => j.lines);
  return json({ ok: true, allocated: lines.length, errors: result.jobs.flatMap((j) => j.errors) });
};
