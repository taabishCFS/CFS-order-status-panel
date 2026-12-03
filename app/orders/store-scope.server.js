// Which stores' orders a list may show. The store the app is open in is always shown. The read-only test stores (READ_ONLY_SHOPS)
// that already have orders saved can be added to the Orders list for viewing; nothing about them can be changed from here.
import { readOnlyShops } from "../settings/read-only.server.js";

/**
 * Returns { shops, options }. `shops` is the shop name (one store) or a list of shop names to read; `options` lists the other stores
 * with orders, [{ shop, count }], for the Store filter. `requested` is "all", one of those stores, or empty (this store only).
 */
export async function storeScope(db, ownShop, requested, env = process.env) {
  const others = readOnlyShops(env).filter((s) => s !== String(ownShop).toLowerCase());
  if (others.length === 0) return { shops: ownShop, options: [] };
  const groups = await db.order.groupBy({ by: ["shop"], where: { shop: { in: others }, archivedAt: null }, _count: { _all: true } });
  const options = groups.map((g) => ({ shop: g.shop, count: g._count._all })).sort((a, b) => a.shop.localeCompare(b.shop));
  if (requested === "all" && options.length > 0) return { shops: [ownShop, ...options.map((o) => o.shop)], options };
  if (options.some((o) => o.shop === requested)) return { shops: requested, options };
  return { shops: ownShop, options };
}
