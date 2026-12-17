import { describe, expect, it } from "vitest";
import { copyBrandSettings, copyPermissions, ensureStore, getDefaultSite, listStores, refreshVendors, refreshVendorsIfStale, saveStore, setDefaultSite } from "./store-setup.server.js";
import { storeScope } from "../orders/store-scope.server.js";
import { upsertOrder } from "../orders/mirror.server.js";
import { listBrands } from "../orders/list-query.server.js";

const HUB = "cfs.myshopify.com";
const UD = "ud.myshopify.com";
const table = (rows, keyOf = () => null) => ({
  rows,
  findMany: async ({ where } = {}) => rows.filter((r) => !where || Object.entries(where).every(([k, v]) => typeof v !== "object" || v === null ? r[k] === v : true)),
  findFirst: async () => rows[0] ?? null,
  create: async ({ data }) => { rows.push({ ...data }); return data; },
  update: async ({ where, data }) => { const r = rows.find((x) => x.id === where.id); Object.assign(r, data); return r; },
});

// A small in-memory Store table.
const storeTable = (rows = []) => ({
  rows,
  findUnique: async ({ where }) => rows.find((r) => r.shop === where.shop) ?? null,
  findFirst: async ({ where } = {}) => rows.find((r) => Object.entries(where ?? {}).every(([k, v]) => r[k] === v)) ?? null,
  findMany: async () => rows,
  create: async ({ data }) => { rows.push({ isHub: false, siteCode: null, ...data }); },
  updateMany: async ({ where, data }) => { for (const r of rows) if (r.isHub === where.isHub && r.shop !== where.NOT.shop) Object.assign(r, data); },
  upsert: async ({ where, create, update }) => { const r = rows.find((x) => x.shop === where.shop); if (r) Object.assign(r, update); else rows.push({ isHub: false, siteCode: null, ...create }); },
});

describe("default site", () => {
  it("saves a known site, clears it, and refuses an unknown one", async () => {
    const orders = [{ shop: UD, site: null }, { shop: UD, site: "TFS" }, { shop: HUB, site: null }];
    const db = { store: storeTable(), order: { updateMany: async ({ where, data }) => { for (const o of orders) if (o.shop === where.shop && o.site === where.site) Object.assign(o, data); } } };
    expect(await setDefaultSite(db, UD, "ud")).toEqual({ ok: true, site: "UD" });
    expect(await getDefaultSite(db, UD)).toBe("UD");
    expect(orders.map((o) => o.site)).toEqual(["UD", "TFS", null]); // existing untagged orders of this store get the site; others stay
    expect((await setDefaultSite(db, UD, "XYZ")).ok).toBe(false);
    expect(await setDefaultSite(db, UD, "")).toEqual({ ok: true, site: null });
    expect(await getDefaultSite(db, UD)).toBeNull();
  });
  it("gives an order without a site tag the store's default site, and leaves a tagged order alone", async () => {
    const saved = [];
    const tx = { store: { findUnique: async () => ({ siteCode: "UD" }) }, order: { findUnique: async () => null, upsert: async ({ create }) => { saved.push(create); } }, orderLine: { deleteMany: async () => {}, createMany: async () => {} } };
    const db = { $transaction: async (fn) => fn(tx) };
    const m = { currency: "GBP", minor: 0 };
    const order = (site) => ({ shop: UD, orderId: "o", name: "#1", site, shopifyUpdatedAt: new Date(), total: m, subtotal: m, discount: m, shipping: m, outstanding: m, refunded: m });
    await upsertOrder(db, { order: order(null), lines: [] });
    await upsertOrder(db, { order: order("TFS"), lines: [] });
    expect(saved.map((s) => s.site)).toEqual(["UD", "TFS"]);
  });
});

describe("stores", () => {
  it("adds a row the first time a store opens the app, and only once", async () => {
    const db = { store: storeTable() };
    await ensureStore(db, UD);
    await ensureStore(db, UD);
    expect(db.store.rows).toEqual([expect.objectContaining({ shop: UD, name: "ud" })]);
  });
  it("saves name and site, and keeps only one hub", async () => {
    const db = { store: storeTable(), order: { updateMany: async () => {} }, $transaction: async (fn) => fn(db) };
    expect(await saveStore(db, { shop: HUB, name: "Hub store", isHub: true })).toEqual({ ok: true });
    expect(await saveStore(db, { shop: UD, siteCode: "ud", isHub: true })).toEqual({ ok: true });
    expect(db.store.rows.map((r) => [r.shop, r.isHub, r.siteCode, r.name])).toEqual([[HUB, false, null, "Hub store"], [UD, true, "UD", "ud"]]);
    expect((await saveStore(db, { shop: "not a store" })).ok).toBe(false);
    expect((await saveStore(db, { shop: UD, siteCode: "XYZ" })).ok).toBe(false);
    expect((await saveStore(db, { shop: UD, name: " " })).ok).toBe(false);
  });
  it("lists every store the app knows, with its orders and whether it is read-only, the hub first", async () => {
    const db = {
      store: storeTable([{ shop: HUB, name: "Hub", siteCode: "CFS", isHub: true }]),
      session: { findMany: async () => [{ shop: UD }, { shop: HUB }] },
      order: { groupBy: async () => [{ shop: UD, _count: { _all: 3 }, _max: { createdAt: new Date("2026-12-10T10:00:00Z") } }, { shop: "old.myshopify.com", _count: { _all: 1 }, _max: { createdAt: null } }] },
    };
    const list = await listStores(db, { READ_ONLY_SHOPS: UD });
    expect(list.map((s) => [s.shop, s.isHub, s.readOnly, s.orders])).toEqual([[HUB, true, false, 0], ["old.myshopify.com", false, false, 1], [UD, false, true, 3]]);
    expect(list.map((s) => [s.linked, s.installed])).toEqual([[true, true], [false, false], [false, true]]);
    expect(list.find((s) => s.shop === UD)).toMatchObject({ name: "ud", siteCode: null, lastOrderAt: "2026-12-10T10:00:00.000Z" });
  });
  it("lets every linked store list the orders of the other linked stores, and an unlinked store see only its own", async () => {
    const groupBy = async ({ where }) => where.shop.in.map((shop) => ({ shop, _count: { _all: 2 } }));
    const rows = [{ shop: HUB, linked: true }, { shop: UD, linked: true }, { shop: "gone.myshopify.com", linked: false }];
    const db = {
      store: {
        findFirst: async ({ where }) => rows.find((r) => r.shop === where.shop && r.linked === where.linked) ?? null,
        findMany: async ({ where }) => rows.filter((r) => r.linked === where.linked && r.shop !== where.shop.not),
      },
      order: { groupBy },
    };
    expect((await storeScope(db, HUB)).shops).toEqual([HUB, UD]);
    expect((await storeScope(db, UD)).shops).toEqual([UD, HUB]);
    expect((await storeScope(db, "gone.myshopify.com")).shops).toBe("gone.myshopify.com");
    expect((await storeScope(db, "new.myshopify.com")).shops).toBe("new.myshopify.com");
  });
  it("adds, unlinks and relinks a store, and never unlinks the hub", async () => {
    const db = { store: storeTable([{ shop: HUB, name: "Hub", isHub: true, linked: true }]), order: { updateMany: async () => {} }, $transaction: async (fn) => fn(db) };
    expect(await saveStore(db, { shop: UD, name: "Urban Deco", siteCode: "ud", linked: true })).toEqual({ ok: true });
    expect(await saveStore(db, { shop: UD, linked: false })).toEqual({ ok: true });
    expect(db.store.rows.find((r) => r.shop === UD)).toMatchObject({ name: "Urban Deco", siteCode: "UD", linked: false });
    expect(await saveStore(db, { shop: UD, linked: true })).toEqual({ ok: true });
    expect((await saveStore(db, { shop: HUB, linked: false })).ok).toBe(false);
    expect(db.store.rows.find((r) => r.shop === HUB).linked).toBe(true);
  });
});

describe("vendors", () => {
  const page = (nodes, next = null) => async () => ({ json: async () => ({ data: { productVendors: { nodes, pageInfo: { hasNextPage: Boolean(next), endCursor: next } } } }) });
  const vendorDb = () => {
    const rows = [];
    return {
      rows,
      $transaction: async (ops) => Promise.all(ops),
      shopVendor: {
        deleteMany: async ({ where }) => { for (let i = rows.length - 1; i >= 0; i -= 1) if (rows[i].shop === where.shop && !where.name.notIn.includes(rows[i].name)) rows.splice(i, 1); },
        upsert: async ({ create, update }) => { const r = rows.find((x) => x.shop === create.shop && x.name === create.name); if (r) Object.assign(r, update); else rows.push({ ...create, syncedAt: new Date() }); },
        findFirst: async () => rows[0] ?? null,
        findMany: async ({ where }) => rows.filter((r) => r.shop === where.shop),
      },
    };
  };
  it("keeps the vendors of the store's products and drops ones that are gone", async () => {
    const db = vendorDb();
    expect(await refreshVendors(db, UD, page(["Rauch", "Bergen", " ", "Rauch"]))).toBe(2);
    expect(db.rows.map((r) => r.name).sort()).toEqual(["Bergen", "Rauch"]);
    await refreshVendors(db, UD, page(["Rauch"]));
    expect(db.rows.map((r) => r.name)).toEqual(["Rauch"]);
  });
  it("refreshes only when the list is old, and never throws", async () => {
    const db = vendorDb();
    expect(await refreshVendorsIfStale(db, UD, page(["Rauch"]))).toBe(true);
    expect(await refreshVendorsIfStale(db, UD, page(["Other"]))).toBe(false);
    expect(await refreshVendorsIfStale(db, UD, page(["Other"]), Date.now() + 7 * 3600 * 1000)).toBe(true);
    expect(await refreshVendorsIfStale(vendorDb(), UD, async () => { throw new Error("down"); })).toBe(false);
  });
  it("lists the brands from this store's orders and its products, not another store's", async () => {
    const db = {
      orderLine: { findMany: async ({ where }) => (where.shop === UD ? [{ vendor: "Rauch" }, { vendor: null }] : [{ vendor: "OnlyCFS" }]) },
      shopVendor: { findMany: async ({ where }) => (where.shop === UD ? [{ name: "Bergen" }] : [{ name: "HubOnly" }]) },
    };
    expect(await listBrands(db, UD)).toEqual(["Bergen", "Rauch", "Unmapped"]);
  });
});

describe("copy from the hub store", () => {
  const hub = (isHub = true) => ({ store: { findFirst: async () => (isHub ? { shop: HUB } : null) } });

  const brandDb = () => {
    const by = { brandTerms: [{ shop: HUB, brand: "Rauch", terms: "credit" }, { shop: HUB, brand: "Bergen", terms: "proforma" }, { shop: HUB, brand: "HubOnly", terms: "credit" }, { shop: UD, brand: "Bergen", terms: "credit" }],
      brandDiscount: [{ shop: HUB, brand: "Rauch", regularHundredths: 500, prepaymentHundredths: 0, collectionHundredths: 100 }],
      supplierContact: [{ shop: HUB, brand: "Rauch", email: "o@rauch.test", cc: null, handOrdered: false, address: "Hall 1" }] };
    const db = hub();
    for (const [name, rows] of Object.entries(by)) db[name] = { rows, findMany: async ({ where }) => rows.filter((r) => r.shop === where.shop), create: async ({ data }) => { rows.push(data); } };
    return db;
  };
  it("copies only the brands this store has and leaves a brand that already has a setting", async () => {
    const db = brandDb();
    const done = await copyBrandSettings(db, { shop: UD, brands: ["Rauch", "Bergen", "Unmapped"] });
    expect(done).toMatchObject({ ok: true, copied: { terms: 1, discounts: 1, contacts: 1 } });
    expect(db.brandTerms.rows.filter((r) => r.shop === UD).map((r) => [r.brand, r.terms])).toEqual([["Bergen", "credit"], ["Rauch", "credit"]]);
    expect(db.supplierContact.rows.find((r) => r.shop === UD)).toMatchObject({ brand: "Rauch", email: "o@rauch.test", address: "Hall 1" });
  });
  it("copies only when another store is marked as the hub", async () => {
    const db = brandDb();
    expect(await copyBrandSettings(db, { shop: HUB, brands: ["Rauch"] })).toEqual({ ok: false, error: "not_allowed" });
    expect(await copyBrandSettings({ ...db, ...hub(false) }, { shop: UD, brands: ["Rauch"] })).toEqual({ ok: false, error: "not_allowed" });
    expect(await copyPermissions({ ...hub(false), staffMember: {} }, { shop: UD })).toEqual({ ok: false, error: "not_allowed" });
  });
  it("copies permissions to staff of the same name and lists those who have not opened the app here", async () => {
    const rows = [
      { id: "a", shop: HUB, name: "Sam Patel", keys: ["stock", "manage_permissions"] },
      { id: "b", shop: HUB, name: "Ann Lee", keys: ["refunds"] },
      { id: "c", shop: UD, name: "sam patel", keys: [] },
    ];
    const db = { ...hub(), staffMember: { findMany: async ({ where }) => rows.filter((r) => r.shop === where.shop), update: async ({ where, data }) => Object.assign(rows.find((r) => r.id === where.id), data) } };
    const done = await copyPermissions(db, { shop: UD });
    expect(done).toEqual({ ok: true, copied: 1, unmatched: ["Ann Lee"] });
    expect(rows.find((r) => r.id === "c").keys).toEqual(["stock", "manage_permissions"]);
  });
});
