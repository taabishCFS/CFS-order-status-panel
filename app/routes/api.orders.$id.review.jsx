import { authenticateOrder } from "../orders/order-scope.server";
import db from "../db.server";
import { permShop } from "../staff/home-shop";
import { readMailConfig } from "../email/config.server";
import { runEmailTick } from "../email/worker.server";
import { fetchProductInfo, getOrderReview, readReview, setOrderReview } from "../orders/order-review.server";

import { refusal } from "../staff/permissions.server";
import { staffFromSession } from "../staff/staff.server";

const ID = /^\d{1,20}$/;
const STATUS = { no_order: 404, unknown_template: 422, email_off: 409, bad_request: 400 };

// GET: this order's review flag. Also answers the browser's OPTIONS preflight.
export const loader = async ({ request, params }) => {
  const { session, cors } = await authenticateOrder(request, params);
  if (!ID.test(params.id ?? "")) return cors(Response.json({ error: "bad_request" }, { status: 400 }));
  return cors(Response.json({ review: await getOrderReview(db, session.shop, `gid://shopify/Order/${params.id}`) }));
};

// POST { eligible }: set the flag; Yes also sends the Trustpilot invitation once. Staff who may email customers only.
export const action = async ({ request, params }) => {
  const { session, cors, admin } = await authenticateOrder(request, params);
  const json = (body, status = 200) => cors(Response.json(body, { status }));
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (!ID.test(params.id ?? "")) return json({ error: "bad_request" }, 400);
  const staff = staffFromSession(session);
  if (!staff) return json({ error: "staff_not_verified" }, 403);
  { const no = await refusal(db, permShop(session), staff, "edit_orders"); if (no) return json(no, 403); }
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "bad_request" }, 400);
  }
  const read = readReview(body);
  if (read.error) return json({ error: read.error }, 400);
  const orderId = `gid://shopify/Order/${params.id}`;
  const productInfo = read.value.eligible ? await fetchProductInfo(admin.graphql, (await db.orderLine.findMany({ where: { shop: session.shop, orderId }, select: { productId: true } })).map((l) => l.productId)) : new Map();
  const done = await setOrderReview(db, { shop: session.shop, orderId, ...read.value, productInfo, actor: staff, config: readMailConfig(process.env) });
  if (!done.ok) return json({ error: done.code }, STATUS[done.code] ?? 400);
  void runEmailTick({ db }).catch((error) => console.error("Email send pass failed", error?.message ?? error));
  return json({ ok: true, review: done.review, note: done.note });
};
