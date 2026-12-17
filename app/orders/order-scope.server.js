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

// The session of the store the order belongs to; `homeShop` stays the store the person signed in to (their permissions are checked there).
const withShop = (session, shop) => Object.assign(Object.create(Object.getPrototypeOf(session)), session, { shop, homeShop: session.homeShop ?? session.shop });

/** Like authenticate.admin(request), but for a route with an order id the admin client and session.shop are the order's own store. */
export async function authenticateOrder(request, params) {
  const ctx = await authenticate.admin(request);
  if (!/^\d{1,20}$/.test(params?.id ?? "")) return ctx;
  let shop = ctx.session.shop;
  try {
    shop = await resolveOrderShop(db, ctx.session.shop, `gid://shopify/Order/${params.id}`);
  } catch (error) {
    console.error(`Order ${params.id}: could not tell which store owns it`, error?.message ?? error); // fall back to this store, as before
  }
  return actingOn(ctx, shop);
}

/** `ctx` (from authenticate.admin) acting on `shop`: unchanged for this store (its records in our table when it is a sister store), switched for another. */
async function actingOn(ctx, shop) {
  const own = ctx.session.shop;
  if (shop === own) {
    let inDb = false;
    try { inDb = await stateInDb(db, own); } catch { /* as before */ }
    return inDb ? { ...ctx, admin: { ...ctx.admin, graphql: withOrderState(db, own, ctx.admin.graphql) } } : ctx;
  }
  let theirs;
  try {
    theirs = await unauthenticated.admin(shop);
  } catch (error) {
    console.error(`${shop} could not be reached`, error?.message ?? error);
    throw Response.json({ error: "store_unreachable", message: `${shop} could not be reached: is the app installed on it?` }, { status: 502 });
  }
  return { ...ctx, session: withShop(ctx.session, shop), admin: { ...theirs.admin, graphql: withOrderState(db, shop, theirs.admin.graphql) }, foreignShop: shop };
}

const ROW_GID = /^gid:\/\/shopify\/(Order|LineItem)\/\d{1,20}$/;

/** Every order and line id (gid) found in a request body, at any depth. */
export function rowIdsIn(body) {
  const orders = new Set();
  const lines = new Set();
  let seen = 0;
  const walk = (v, depth) => {
    if (seen++ > 5000 || depth > 4) return;
    if (typeof v === "string") { const m = ROW_GID.exec(v); if (m) (m[1] === "Order" ? orders : lines).add(v); return; }
    if (Array.isArray(v)) return v.forEach((x) => walk(x, depth + 1));
    if (v && typeof v === "object") Object.values(v).forEach((x) => walk(x, depth + 1));
  };
  walk(body, 0);
  return { orders: [...orders], lines: [...lines] };
}

/** The stores that own these rows, from the saved orders and lines. */
export async function shopsOfRows(database, { orders, lines }) {
  const [o, l] = await Promise.all([
    orders.length ? database.order.findMany({ where: { orderId: { in: orders } }, select: { shop: true } }) : [],
    lines.length ? database.orderLine.findMany({ where: { lineId: { in: lines } }, select: { shop: true } }) : [],
  ]);
  return [...new Set([...o, ...l].map((r) => r.shop))];
}

/** The refund ids (rows of the refund list) in a request body: `id`, or `ids`. */
export const refundIdsIn = (body) => [...new Set([body?.id, ...(Array.isArray(body?.ids) ? body.ids : [])].filter((v) => typeof v === "string" && v.length > 0 && v.length <= 40))].slice(0, 500);

/** The stores that own these refund rows. */
export async function shopsOfRefunds(database, ids) {
  if (ids.length === 0) return [];
  return [...new Set((await database.refundRequest.findMany({ where: { id: { in: ids } }, select: { shop: true } })).map((r) => r.shop))];
}

// The store a list action acts on, from the stores that own the ticked rows (see authenticateRows).
async function actOnRowShops(ctx, shops) {
  const own = ctx.session.shop;
  const others = shops.filter((s) => s !== own);
  if (others.length === 0) return ctx;
  if (shops.length > 1) throw Response.json({ error: "mixed_stores", message: "The ticked rows belong to different stores. Tick the rows of one store at a time." }, { status: 409 });
  if (!(await canReadStore(db, own, others[0]))) return ctx;
  return actingOn(ctx, others[0]);
}

/** Like authenticateRows, for the refund list, whose rows are sent by refund id. */
export async function authenticateRefunds(request) {
  const ctx = await authenticate.admin(request);
  if (request.method !== "POST") return ctx;
  let shops = [];
  try {
    shops = await shopsOfRefunds(db, refundIdsIn(await request.clone().json()));
  } catch {
    return ctx;
  }
  return actOnRowShops(ctx, shops);
}

/**
 * Like authenticate.admin(request) for an action on ticked rows of a list (they send order or line ids in the body). When every ticked row belongs
 * to one other linked store the action acts on that store; rows of several stores at once are refused with a plain message.
 */
export async function authenticateRows(request) {
  const ctx = await authenticate.admin(request);
  if (request.method !== "POST") return ctx;
  let shops = [];
  try {
    const body = await request.clone().json();
    shops = await shopsOfRows(db, rowIdsIn(body));
  } catch {
    return ctx; // not a JSON body, or the lookup failed: act on this store as before
  }
  const own = ctx.session.shop;
  const others = shops.filter((s) => s !== own);
  if (others.length === 0) return ctx;
  if (shops.length > 1) throw Response.json({ error: "mixed_stores", message: "The ticked rows belong to different stores. Tick the rows of one store at a time." }, { status: 409 });
  if (!(await canReadStore(db, own, others[0]))) return ctx;
  return actingOn(ctx, others[0]);
}

