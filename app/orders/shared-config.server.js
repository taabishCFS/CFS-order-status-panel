// The team's setup is the same on every store (see SHARED_MODELS), so a store
// that is linked and is not the hub uses the hub's. This wraps the database client: every read or write of those tables that names
// such a store's `shop` is made on the hub's `shop` instead. The hub and stores that are not linked are left as they are.
// Everything that is setup rather than a store's own orders: suppliers, brand terms, sites and email templates, settings, staff and their
// permissions, delivery areas, drivers, vans and slots, free stock and container stock, callers, Minerva and supplier collections.
export const SHARED_MODELS = [
  "supplierContact", "brandTerms", "brandDiscount", "emailSite", "emailTemplate", "emailTemplateVersion", "shopSetting", "staffMember",
  "area", "driver", "van", "deliverySlot", "freeStock", "containerStock", "containerFreight", "feedbackCaller", "minervaBrand", "supplierCollection", "staffLogin", "brandStock",
  "supportMailbox", "supportDepartment", "supportTicket", "supportMessage", "supportTicketOrder", "supportEvent", "supportRule", "supportAttachment",
  "supplierMaster", "supplierDateLog", "stockRun", "stockMailbox", "stockMailFile",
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

// The columns that make a row of each shared table unique within a shop (any one set clashing is a clash). null: no unique key, every row moves.
const UNIQUE = {
  supplierContact: [["brand"]], brandTerms: [["brand"]], brandDiscount: [["brand"]], emailSite: [["code"]], emailTemplate: [["key"]],
  emailTemplateVersion: [["key", "version"]], shopSetting: [[]], staffMember: [["staffId"]], area: [["name"], ["seq"]], driver: [["name"]],
  van: [["name"]], deliverySlot: [["label"]], freeStock: null, containerStock: null, containerFreight: null, feedbackCaller: [["name"]],
  minervaBrand: [["brand"]], supplierCollection: [["brand", "vanId", "date"]], staffLogin: null, brandStock: [["brand"]],
  supportMailbox: [["address"]], supportDepartment: [["name"]], supportTicket: [["mailboxId", "threadKey"]], supportMessage: null, supportTicketOrder: null, supportEvent: null, supportRule: [["kind", "pattern"]], supportAttachment: null,
  supplierMaster: [["name"]], supplierDateLog: null, stockRun: null, stockMailbox: [["address"]], stockMailFile: null, // a clash on the Brand ID too is caught below (the row stays where it is)
};
const tuple = (row, cols) => JSON.stringify(cols.map((c) => row[c]));

/**
 * Moves the team's setup from the old hub to the new one when the hub changes, so nothing looks missing. A row whose key already exists on the
 * new hub is left where it is and the new hub's row is kept (nothing is overwritten or deleted). `base` must be the plain client, not the one
 * from sharedConfig (that one would turn these shops back into the hub). Returns { moved, kept }.
 */
export async function moveSharedSetup(base, from, to) {
  let moved = 0;
  let kept = 0;
  if (!from || !to || from === to) return { moved, kept };
  for (const model of SHARED_MODELS) {
    const sets = UNIQUE[model];
    const table = base[model];
    if (!table) continue;
    if (sets === null) { moved += (await table.updateMany({ where: { shop: from }, data: { shop: to } })).count; continue; }
    const [mine, theirs] = await Promise.all([table.findMany({ where: { shop: from } }), table.findMany({ where: { shop: to } })]);
    const taken = sets.map((cols) => new Set(theirs.map((r) => tuple(r, cols))));
    for (const row of mine) {
      if (sets.some((cols, i) => taken[i].has(tuple(row, cols)))) { kept += 1; continue; }
      try {
        const where = { shop: from, ...Object.fromEntries(sets[0].map((c) => [c, row[c]])) };
        moved += (await table.updateMany({ where, data: { shop: to } })).count;
        sets.forEach((cols, i) => taken[i].add(tuple(row, cols)));
      } catch (error) {
        if (error?.code !== "P2002") throw error;
        kept += 1;
      }
    }
  }
  return { moved, kept };
}
