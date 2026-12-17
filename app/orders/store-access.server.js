// Which stores may read another store's orders. Every linked store (Stores page) sees every other linked store: the data is shared, so a
// change made in one store shows in the others. Reading only: another store's order is never changed through this.
import { isMutation } from "../settings/read-only.server.js";
import { stateInDb } from "./order-state.server.js";

const SHOP = /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/i;
export const MAX_QUERY = 20000;

const isLinked = async (db, shop) => Boolean(await db.store.findFirst({ where: { shop: String(shop).toLowerCase(), linked: true }, select: { shop: true } }));

/** True when `requester` (the store the app is open in) may read `target`'s orders: two different linked stores. */
export async function canReadStore(db, requester, target) {
  if (typeof target !== "string" || !SHOP.test(target)) return false;
  if (target.toLowerCase() === String(requester).toLowerCase()) return false;
  return (await isLinked(db, requester)) && (await isLinked(db, target));
}

/** True when the order page may go through the server for `target`: another linked store, or this store itself when its records live in our table. */
export async function canUseStore(db, requester, target) {
  if (typeof target === "string" && target.toLowerCase() === String(requester).toLowerCase()) return stateInDb(db, String(requester).toLowerCase());
  return canReadStore(db, requester, target);
}

// The only changes the order page may make on another store: its status record (saved in our table) and the status tag.
export const ORDER_PAGE_MUTATION = /^\s*(?:#.*\n\s*)*mutation\s+(CfsStatusSave|CfsTagsAdd|CfsTagsRemove)\b/;

/** Checks a request to read another store's data. Returns { ok: true, shop, query, variables } or { ok: false, status, error, message }. */
export async function checkStoreRead(db, requester, body) {
  const query = typeof body?.query === "string" ? body.query : "";
  if (!query || query.length > MAX_QUERY) return { ok: false, status: 400, error: "bad_request", message: "The request is empty or too long." };
  const mutation = isMutation(query);
  if (mutation && !ORDER_PAGE_MUTATION.test(query)) return { ok: false, status: 403, error: "read_only", message: "That change cannot be made on another store from here." };
  if (!(await canUseStore(db, requester, body?.shop))) return { ok: false, status: 403, error: "not_linked", message: "That store is not linked to this one. Link it on the Stores page." };
  return { ok: true, mutation, shop: String(body.shop).toLowerCase(), query, variables: body?.variables && typeof body.variables === "object" ? body.variables : {} };
}
