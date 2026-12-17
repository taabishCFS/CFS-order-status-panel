// The team's setup is the same on every store (see SHARED_MODELS), so a store
// that is linked and is not the hub uses the hub's. This wraps the database client: every read or write of those tables that names
// such a store's `shop` is made on the hub's `shop` instead. The hub and stores that are not linked are left as they are.
// Everything that is setup rather than a store's own orders: suppliers, brand terms, sites and email templates, settings, staff and their
// permissions, delivery areas, drivers, vans and slots, free stock and container stock, callers, Minerva and supplier collections.
export const SHARED_MODELS = [
  "supplierContact", "brandTerms", "brandDiscount", "emailSite", "emailTemplate", "emailTemplateVersion", "shopSetting", "staffMember",
  "area", "driver", "van", "deliverySlot", "freeStock", "containerStock", "containerFreight", "feedbackCaller", "minervaBrand", "supplierCollection",
];
const TTL_MS = 30 * 1000;

/** The shop whose suppliers and terms `shop` uses, or null when it uses its own. `cache` is { map, at }. */
export async function hubOf(base, shop, cache, now = Date.now()) {
  if (now - cache.at > TTL_MS) { cache.map.clear(); cache.at = now; }
  if (cache.map.has(shop)) return cache.map.get(shop);
  const hub = await base.store.findFirst({ where: { isHub: true }, select: { shop: true } });
  let target = null;
  if (hub && hub.shop !== shop && (await base.store.findFirst({ where: { shop, linked: true }, select: { shop: true } }))) target = hub.shop;
  cache.map.set(shop, target);
  return target;
}

const shopsIn = (v, out = new Set()) => {
  if (Array.isArray(v)) v.forEach((x) => shopsIn(x, out));
  else if (v && typeof v === "object" && !(v instanceof Date)) for (const [k, x] of Object.entries(v)) { if (k === "shop" && typeof x === "string") out.add(x); else shopsIn(x, out); }
  return out;
};
const swap = (v, to) => {
  if (Array.isArray(v)) return v.map((x) => swap(x, to));
  if (!v || typeof v !== "object" || v instanceof Date) return v;
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === "shop" && typeof x === "string" && to.has(x) ? to.get(x) : swap(x, to)]));
};

/** `args` with every `shop` that uses the hub's settings turned into the hub's shop. */
export async function toHub(base, args, cache = { map: new Map(), at: Date.now() }) {
  const to = new Map();
  for (const s of shopsIn(args)) { const hub = await hubOf(base, s, cache); if (hub) to.set(s, hub); }
  return to.size ? swap(args, to) : args;
}

/** The client with the shared tables pointed at the hub. */
export function sharedConfig(prisma) {
  const cache = { map: new Map(), at: Date.now() };
  const hook = { async $allOperations({ args, query }) { return query(await toHub(prisma, args, cache)); } };
  return prisma.$extends({ query: Object.fromEntries(SHARED_MODELS.map((m) => [m, hook])) });
}
