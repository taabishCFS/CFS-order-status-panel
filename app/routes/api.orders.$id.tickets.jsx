import { authenticateOrder } from "../orders/order-scope.server";
import db from "../db.server";
import { ticketsForOrder } from "../support/tickets.server";

// GET: the support tickets linked to this order, newest first.
export const loader = async ({ request, params }) => {
  const { session, cors } = await authenticateOrder(request, params);
  if (!/^\d{1,20}$/.test(params.id ?? "")) return cors(Response.json({ error: "bad_request" }, { status: 400 }));
  return cors(Response.json({ tickets: await ticketsForOrder(db, session.homeShop ?? session.shop, `gid://shopify/Order/${params.id}`) }));
};
