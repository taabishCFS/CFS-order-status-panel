// Which stores' orders a list shows. The store the app is open in is always shown. A linked store (Stores page) also shows the orders of
// every other linked store that has orders saved, mixed into the same list, so a change made in one store shows in the others. A store
// that is not linked sees only its own. Another store's orders can be looked at here but not changed (rows come back marked viewOnly).

/**
 * Returns { shops, options }. `shops` is the shop name (one store) or a list of shop names to read, own store first; `options` lists the
 * other linked stores with orders, [{ shop, count }].
 */
export async function storeScope(db, ownShop) {
  const own = String(ownShop).toLowerCase();
  const mine = await db.store?.findFirst({ where: { shop: own, linked: true }, select: { shop: true } });
  if (!mine) return { shops: ownShop, options: [] };
  const linked = (await db.store.findMany({ where: { linked: true, shop: { not: own } }, select: { shop: true } })).map((r) => r.shop);
  if (linked.length === 0) return { shops: ownShop, options: [] };
  const groups = await db.order.groupBy({ by: ["shop"], where: { shop: { in: linked }, archivedAt: null }, _count: { _all: true } });
  const options = groups.map((g) => ({ shop: g.shop, count: g._count._all })).sort((a, b) => a.shop.localeCompare(b.shop));
  return options.length === 0 ? { shops: ownShop, options } : { shops: [ownShop, ...options.map((o) => o.shop)], options };
}
