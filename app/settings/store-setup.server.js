import { backfillPage } from "../orders/backfill.server.js";
import { readOnlyShops } from "./read-only.server.js";

// Setting a store up: the site its orders belong to, the brands (vendors) its products carry, and copying brand settings and
// staff permissions from the hub store so a smaller store that sells a subset of the same brands does not start from blank.

export const SITE_CODES = ["CFS", "TFS", "FURN", "UD", "MM", "eBay"];
const VENDOR_STALE_MS = 6 * 60 * 60 * 1000;

const VENDORS = `query Vendors($after: String) { productVendors(first: 250, after: $after) { nodes pageInfo { hasNextPage endCursor } } }`;

const shortName = (shop) => String(shop).replace(/\.myshopify\.com$/i, "");

/** The hub store (the one marked as hub on the Stores page), or null. */
export async function hubShop(db) {
  return (await db.store.findFirst({ where: { isHub: true }, select: { shop: true } }))?.shop ?? null;
}

/** Make sure the store has a Stores row (the first time it opens the app). Never throws. */
export async function ensureStore(db, shop) {
  try {
    if (await db.store.findUnique({ where: { shop }, select: { shop: true } })) return;
    await db.store.create({ data: { shop, name: shortName(shop) } });
  } catch (error) {
    if (error?.code !== "P2002") console.error(`Store row not created for ${shop}`, error?.message ?? error);
  }
}

export async function getDefaultSite(db, shop) {
  return (await db.store.findUnique({ where: { shop }, select: { siteCode: true } }))?.siteCode ?? null;
}

const siteOf = (input) => {
  const text = String(input ?? "").trim();
  return text === "" ? { site: null } : { site: SITE_CODES.find((s) => s.toLowerCase() === text.toLowerCase()) ?? undefined };
};

/** Save the default site. "" clears it. Returns { ok: true, site } or { ok: false, error: "bad_request", message }. */
export async function setDefaultSite(db, shop, input) {
  const { site } = siteOf(input);
  if (site === undefined) return { ok: false, error: "bad_request", message: `The site must be one of ${SITE_CODES.join(", ")}.` };
  await db.store.upsert({ where: { shop }, create: { shop, name: shortName(shop), siteCode: site }, update: { siteCode: site } });
  if (site) await db.order.updateMany({ where: { shop, site: null }, data: { site } });
  return { ok: true, site };
}

/**
 * Every store the app knows: ones with a Stores row, ones that installed it, and ones with orders saved.
 * [{ shop, name, siteCode, isHub, linked, installed, readOnly, orders, lastOrderAt }], the hub first, then linked stores, then the rest.
 */
export async function listStores(db, env = process.env) {
  const [rows, sessions, groups] = await Promise.all([
    db.store.findMany(),
    db.session.findMany({ select: { shop: true }, distinct: ["shop"] }),
    db.order.groupBy({ by: ["shop"], where: { archivedAt: null }, _count: { _all: true }, _max: { createdAt: true } }),
  ]);
  const byShop = new Map(rows.map((r) => [r.shop, r]));
  const installedShops = new Set(sessions.map((x) => x.shop));
  const orders = new Map(groups.map((g) => [g.shop, g]));
  const shops = new Set([...byShop.keys(), ...sessions.map((x) => x.shop), ...orders.keys()]);
  const read = readOnlyShops(env);
  return [...shops].map((shop) => {
    const row = byShop.get(shop);
    const g = orders.get(shop);
    return { shop, name: row?.name ?? shortName(shop), siteCode: row?.siteCode ?? null, isHub: Boolean(row?.isHub), linked: Boolean(row && row.linked !== false), installed: installedShops.has(shop), readOnly: read.includes(shop.toLowerCase()), orders: g?._count._all ?? 0, lastOrderAt: g?._max.createdAt?.toISOString?.() ?? null };
  }).sort((a, b) => Number(b.isHub) - Number(a.isHub) || Number(b.linked) - Number(a.linked) || a.name.localeCompare(b.name));
}

/**
 * Save one store's name, site, hub flag and whether it is linked (any of them; a store that is not known yet is added). Only one store is
 * the hub, so marking one clears the others; the hub cannot be unlinked. Unlinking keeps the store's orders.
 * Returns { ok: true } or { ok: false, error: "bad_request", message }.
 */
export async function saveStore(db, { shop, name, siteCode, isHub, linked }) {
  if (typeof shop !== "string" || !/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/i.test(shop)) return { ok: false, error: "bad_request", message: "That is not a store address (it ends in .myshopify.com)." };
  const data = {};
  if (name !== undefined) {
    const text = String(name).trim();
    if (!text || text.length > 60) return { ok: false, error: "bad_request", message: "Give the store a name of up to 60 characters." };
    data.name = text;
  }
  if (siteCode !== undefined) {
    const { site } = siteOf(siteCode);
    if (site === undefined) return { ok: false, error: "bad_request", message: `The site must be one of ${SITE_CODES.join(", ")}.` };
    data.siteCode = site;
  }
  if (isHub !== undefined) data.isHub = Boolean(isHub);
  if (linked !== undefined) data.linked = Boolean(linked);
  const key = shop.toLowerCase();
  if (data.linked === false) {
    // The hub is the store the team works from: it cannot be removed. Make another store the hub first.
    if (data.isHub || (await db.store.findFirst({ where: { shop: key, isHub: true }, select: { shop: true } }))) return { ok: false, error: "bad_request", message: "The hub cannot be removed. Make another store the hub first." };
  }
  if (data.isHub) data.linked = true;
  await db.$transaction(async (tx) => {
    if (data.isHub) await tx.store.updateMany({ where: { isHub: true, NOT: { shop: key } }, data: { isHub: false } });
    await tx.store.upsert({ where: { shop: key }, create: { shop: key, name: data.name ?? shortName(key), ...data }, update: data });
    // Orders saved before the site was set belong to it too (an order with its own site tag keeps that).
    if (data.siteCode) await tx.order.updateMany({ where: { shop: key, site: null }, data: { site: data.siteCode } });
  });
  return { ok: true };
}

/**
 * Reads every vendor of the store's products from Shopify and keeps them. Returns how many vendors the store has.
 * A vendor that is gone from Shopify is removed here too.
 */
export async function refreshVendors(db, shop, graphql) {
  const names = [];
  let after = null;
  for (let page = 0; page < 20; page += 1) {
    const body = await (await graphql(VENDORS, { variables: { after } })).json();
    if (body.errors?.length) throw new Error(body.errors.map((e) => e.message).join("; "));
    const conn = body.data?.productVendors;
    for (const n of conn?.nodes ?? []) if (String(n ?? "").trim()) names.push(String(n).trim());
    if (!conn?.pageInfo?.hasNextPage) break;
    after = conn.pageInfo.endCursor;
  }
  const unique = [...new Set(names)];
  await db.$transaction([
    db.shopVendor.deleteMany({ where: { shop, name: { notIn: unique } } }),
    ...unique.map((name) => db.shopVendor.upsert({ where: { shop_name: { shop, name } }, create: { shop, name }, update: { syncedAt: new Date() } })),
  ]);
  return unique.length;
}

/** Refresh the vendor list when it was never read or is old. Never throws: a failed refresh leaves the old list. */
export async function refreshVendorsIfStale(db, shop, graphql, now = Date.now()) {
  try {
    const newest = await db.shopVendor.findFirst({ where: { shop }, orderBy: { syncedAt: "desc" }, select: { syncedAt: true } });
    if (newest && now - newest.syncedAt.getTime() < VENDOR_STALE_MS) return false;
    await refreshVendors(db, shop, graphql);
    return true;
  } catch (error) {
    console.error(`Vendor list not refreshed for ${shop}`, error?.message ?? error);
    return false;
  }
}

/** The vendor names kept for this store. */
export async function storedVendors(db, shop) {
  return (await db.shopVendor.findMany({ where: { shop }, select: { name: true } })).map((v) => v.name);
}

const brandKey = (b) => String(b ?? "").trim().toLowerCase();

/**
 * Copy brand settings (supplier terms, discounts, how to order from the supplier) from the hub store (see the Stores page) to this one.
 * Only brands this store has (its vendors and ordered brands) are copied, and a brand that already has a setting here is left alone.
 * Returns { ok: true, copied: { terms, discounts, contacts }, skipped } or { ok: false, error }.
 */
export async function copyBrandSettings(db, { shop, brands }) {
  const from = await hubShop(db);
  if (!from || shop === from) return { ok: false, error: "not_allowed" };
  const mine = new Set(brands.map(brandKey));
  const copied = { terms: 0, discounts: 0, contacts: 0 };
  let skipped = 0;
  const wants = (b) => mine.has(brandKey(b));

  const [terms, discounts, contacts, haveTerms, haveDiscounts, haveContacts] = await Promise.all([
    db.brandTerms.findMany({ where: { shop: from } }),
    db.brandDiscount.findMany({ where: { shop: from } }),
    db.supplierContact.findMany({ where: { shop: from } }),
    db.brandTerms.findMany({ where: { shop }, select: { brand: true } }),
    db.brandDiscount.findMany({ where: { shop }, select: { brand: true } }),
    db.supplierContact.findMany({ where: { shop }, select: { brand: true } }),
  ]);
  const had = (rows) => new Set(rows.map((r) => brandKey(r.brand)));
  const [hasTerms, hasDiscounts, hasContacts] = [had(haveTerms), had(haveDiscounts), had(haveContacts)];

  for (const r of terms) {
    if (!wants(r.brand) || hasTerms.has(brandKey(r.brand))) { skipped += 1; continue; }
    await db.brandTerms.create({ data: { shop, brand: r.brand, terms: r.terms, updatedByName: "Copied from the hub store" } });
    copied.terms += 1;
  }
  for (const r of discounts) {
    if (!wants(r.brand) || hasDiscounts.has(brandKey(r.brand))) { skipped += 1; continue; }
    await db.brandDiscount.create({ data: { shop, brand: r.brand, regularHundredths: r.regularHundredths, prepaymentHundredths: r.prepaymentHundredths, collectionHundredths: r.collectionHundredths, updatedByName: "Copied from the hub store" } });
    copied.discounts += 1;
  }
  for (const r of contacts) {
    if (!wants(r.brand) || hasContacts.has(brandKey(r.brand))) { skipped += 1; continue; }
    await db.supplierContact.create({ data: { shop, brand: r.brand, email: r.email, cc: r.cc, handOrdered: r.handOrdered, address: r.address, updatedBy: "Copied from the hub store" } });
    copied.contacts += 1;
  }
  return { ok: true, copied, skipped };
}

/**
 * Copy what each staff member may do from the hub store, matching people by name (they must have opened the app on this store once).
 * Returns { ok: true, copied, unmatched: [names] } or { ok: false, error }.
 */
export async function copyPermissions(db, { shop }) {
  const from = await hubShop(db);
  if (!from || shop === from) return { ok: false, error: "not_allowed" };
  const [theirs, mine] = await Promise.all([db.staffMember.findMany({ where: { shop: from } }), db.staffMember.findMany({ where: { shop } })]);
  const byName = new Map(mine.map((m) => [m.name.trim().toLowerCase(), m]));
  let copied = 0;
  const unmatched = [];
  for (const t of theirs) {
    const m = byName.get(t.name.trim().toLowerCase());
    if (!m) { unmatched.push(t.name); continue; }
    await db.staffMember.update({ where: { id: m.id }, data: { keys: t.keys, updatedBy: "Copied from the hub store" } });
    copied += 1;
  }
  return { ok: true, copied, unmatched };
}

const ONBOARD_PAGES = 40; // 25 orders a page: the newest 1,000 orders are copied when a store installs the app

/**
 * What a store needs the first time the app is installed on it, so a new store works without setup: its Stores row, its brand list,
 * and a copy of its existing orders (only when none are saved yet; the order webhooks keep it current afterwards).
 * Returns { orders } with how many orders were copied. A failed step is logged and never stops the others.
 */
export async function onboardStore(db, { shop, graphql, pages = ONBOARD_PAGES }) {
  await ensureStore(db, shop);
  await refreshVendors(db, shop, graphql).catch((e) => console.error(`Onboarding ${shop}: brands not read`, e?.message ?? e));
  let orders = 0;
  try {
    if ((await db.order.count({ where: { shop } })) > 0) return { orders };
    let after = null;
    for (let i = 0; i < pages; i += 1) {
      const page = await backfillPage({ db, graphql, shop, after, newest: false });
      orders += page.count;
      if (!page.hasNext) break;
      after = page.endCursor;
    }
  } catch (error) {
    console.error(`Onboarding ${shop}: orders not copied after ${orders}`, error?.message ?? error);
  }
  return { orders };
}
