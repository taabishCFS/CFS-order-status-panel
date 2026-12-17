// Which store an order page request acts on. The page of an order that belongs to another linked store sends its requests to the same
// routes as any order (/api/orders/:id/...). This finds the order's own store, so the route reads that store, keeps its own records under
// that store, and saves the status record in our table (OrderState) instead of that store's metafield.
import db from "../db.server";
import { authenticate, unauthenticated } from "../shopify.server";
import { canReadStore } from "./store-access.server";
import { stateInDb, withOrderState } from "./order-state.server";

/** The store that owns `orderId`: `ownShop` when the order is its own (or unknown), else another linked store that holds it. */
export async function resolveOrderShop(database, ownShop, orderId) {
  if (await database.order.findFirst({ where: { shop: ownShop, orderId }, select: { id: true } })) return ownShop;
  const other = await database.order.findFirst({ where: { orderId, shop: { not: ownShop } }, select: { shop: true } });
  return other && (await canReadStore(database, ownShop, other.shop)) ? other.shop : ownShop;
}

const withShop = (session, shop) => Object.assign(Object.create(Object.getPrototypeOf(session)), session, { shop });

/** Like authenticate.admin(request), but for a route with an order id the admin client and session.shop are the order's own store. */
export async function authenticateOrder(request, params) {
  const ctx = await authenticate.admin(request);
  if (!/^\d{1,20}$/.test(params?.id ?? "")) return ctx;
  const own = ctx.session.shop;
  let shop = own;
  let inDb = false;
  try {
    shop = await resolveOrderShop(db, own, `gid://shopify/Order/${params.id}`);
    inDb = shop === own && (await stateInDb(db, own));
  } catch (error) {
    console.error(`Order ${params.id}: could not tell which store owns it`, error?.message ?? error); // fall back to this store, as before
  }
  if (shop === own) return inDb ? { ...ctx, admin: { ...ctx.admin, graphql: withOrderState(db, own, ctx.admin.graphql) } } : ctx;
  let theirs;
  try {
    theirs = await unauthenticated.admin(shop);
  } catch (error) {
    console.error(`Order ${params.id}: ${shop} could not be reached`, error?.message ?? error);
    throw Response.json({ error: "store_unreachable", message: `${shop} could not be reached: is the app installed on it?` }, { status: 502 });
  }
  return { ...ctx, session: withShop(ctx.session, shop), admin: { ...theirs.admin, graphql: withOrderState(db, shop, theirs.admin.graphql) }, foreignShop: shop };
}

