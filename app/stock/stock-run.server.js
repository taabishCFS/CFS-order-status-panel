// The Stock update page's work: settings (switch and target stores), a preview of a stock list against each target store, and the run that
// writes it. A run is saved in StockRun so the page can show progress and the log; it goes on in this server after the request has answered.
import { expandNameRows } from "./stock-name-match.js";
import { isReadOnlyShop, READ_ONLY_MESSAGE } from "../settings/read-only.server.js";
import { planStock } from "./stock-rules.js";
import { applyPlan, readItems, readTypes } from "./stock-shopify.server.js";

const SHOW = 300; // rows of each list sent to the page
const STALE_MS = 30 * 60 * 1000;

/** The shops named in the setting that are known stores; the hub when none is set. */
export const pickTargets = (saved, stores) => {
  const known = new Set(stores.map((s) => s.shop));
  const wanted = Array.isArray(saved) ? saved.filter((s) => known.has(s)) : [];
  if (wanted.length) return wanted;
  const hub = stores.find((s) => s.isHub) ?? stores[0];
  return hub ? [hub.shop] : [];
};

export async function loadStockSettings(db, shop, env = process.env) {
  const [row, stores] = await Promise.all([
    db.shopSetting.findFirst({ where: { shop }, select: { stockUpdatesOn: true, stockTargetShops: true } }),
    db.store.findMany({ select: { shop: true, name: true, isHub: true }, orderBy: { shop: "asc" } }),
  ]);
  return {
    on: Boolean(row?.stockUpdatesOn),
    targets: pickTargets(row?.stockTargetShops, stores),
    stores: stores.map((s) => ({ shop: s.shop, name: s.name, isHub: s.isHub, readOnly: isReadOnlyShop(s.shop, env) })),
  };
}

export async function saveStockSettings(db, shop, input, actor) {
  const stores = await db.store.findMany({ select: { shop: true, isHub: true } });
  const known = new Set(stores.map((s) => s.shop));
  const targets = Array.isArray(input?.targets) ? [...new Set(input.targets.filter((t) => known.has(t)))] : [];
  if (!targets.length) return { ok: false, error: "bad_request", message: "Choose at least one store to update." };
  const data = { stockUpdatesOn: Boolean(input?.on), stockTargetShops: targets, updatedById: actor?.id ?? null, updatedByName: actor?.name ?? null };
  await db.shopSetting.upsert({ where: { shop }, create: { shop, ...data }, update: data });
  return { ok: true };
}

const splitVendors = (v) => String(v ?? "").split(";").map((s) => s.trim()).filter(Boolean);
const cut = (list) => list.slice(0, SHOW);
const shape = (plan) => ({
  counts: plan.counts, matchKey: plan.matchKey,
  changes: cut(plan.changes).map((c) => ({ variantId: c.item.variantId, sku: c.item.sku, title: `${c.item.productTitle}${c.item.option ? ` (${c.item.option})` : ""}`, code: c.item.codes[plan.matchKey], before: c.before, qty: c.qty, status: c.status, dueDate: c.dueDate, delivery: c.delivery, write: c.write })),
  skipped: cut(plan.skipped).map((s) => ({ sku: s.item.sku, title: s.item.productTitle, reason: s.reason })),
  notInList: cut(plan.notInList).map((i) => ({ sku: i.sku, title: `${i.productTitle}${i.option ? ` (${i.option})` : ""}`, code: i.codes[plan.matchKey], reason: i.reason ?? "" })),
  notInShopify: cut(plan.notInShopify).map((r) => ({ code: r.code, onHand: r.onHand, status: r.status })),
});

/** The supplier's record and what it needs to be updated, or { error, message }. */
async function supplierFor(db, shop, supplierId) {
  const sup = await db.supplierMaster.findFirst({ where: { shop, id: supplierId } });
  if (!sup) return { error: "not_found", message: "That supplier was not found." };
  const vendors = splitVendors(sup.vendor);
  if (!vendors.length) return { error: "no_brand", message: `${sup.name} is not linked to a Shopify brand. Link it on the Supplier master page first.` };
  return { sup, vendors };
}

/** The plan for one target store, or { error }. `getAdmin(shop)` gives that store's Admin API client. */
async function planFor(getAdmin, target, vendors, rows, leadTime, today) {
  try {
    const admin = await getAdmin(target);
    const items = await readItems(admin.graphql, vendors);
    return { admin, items, plan: planStock(items, expandNameRows(items, rows), { leadTime, today }) }; // name rows (lists with no codes) become SKU rows
  } catch (e) {
    return { error: e?.message ?? String(e) };
  }
}

/** A look at what the list would do in every target store. Nothing is written. */
export async function previewStock(db, shop, { supplierId, rows, getAdmin, today = new Date(), env = process.env }) {
  const got = await supplierFor(db, shop, supplierId);
  if (got.error) return { ok: false, ...got };
  if (!Array.isArray(rows) || !rows.length) return { ok: false, error: "bad_request", message: "The stock list has no rows." };
  const settings = await loadStockSettings(db, shop, env);
  const stores = [];
  for (const target of settings.targets) {
    const done = await planFor(getAdmin, target, got.vendors, rows, got.sup.deliveryTime, today);
    stores.push({ shop: target, readOnly: isReadOnlyShop(target, env), ...(done.error ? { error: done.error } : shape(done.plan)) });
  }
  return { ok: true, supplier: { id: got.sup.id, name: got.sup.name, vendors: got.vendors, deliveryTime: got.sup.deliveryTime ?? "" }, on: settings.on, stores };
}

async function runOne(db, runId, { admin, plan }) {
  try {
    const types = await readTypes(admin.graphql);
    const result = await applyPlan(admin.graphql, plan, { types });
    await db.stockRun.update({ where: { id: runId }, data: { status: result.failed.length && !result.quantities && !result.metafields ? "failed" : "done", result: { ...result, failed: result.failed.slice(0, 50), failedCount: result.failed.length }, finishedAt: new Date() } });
  } catch (e) {
    await db.stockRun.update({ where: { id: runId }, data: { status: "failed", error: e?.message ?? String(e), finishedAt: new Date() } });
  }
}

/**
 * Starts the update in every target store (the list is read and planned again, so it is never older than this moment). Returns at once with the
 * runs; the writing goes on afterwards. `wait: true` (tests) returns when every run has finished.
 */
export async function startStockRun(db, shop, { supplierId, rows, getAdmin, actor, today = new Date(), env = process.env, wait = false, onPlanned = null }) {
  const settings = await loadStockSettings(db, shop, env);
  if (!settings.on) return { ok: false, error: "switched_off", message: "Stock updates are switched off. Switch them on in the settings above first." };
  const got = await supplierFor(db, shop, supplierId);
  if (got.error) return { ok: false, ...got };
  if (!Array.isArray(rows) || !rows.length) return { ok: false, error: "bad_request", message: "The stock list has no rows." };
  const started = [];
  const jobs = [];
  let told = false; // onPlanned hears about the lists once, from the first store that is planned
  for (const target of settings.targets) {
    const base = { shop, targetShop: target, brand: got.sup.name, vendors: got.vendors.join("; "), byName: actor?.name ?? null };
    if (isReadOnlyShop(target, env)) {
      started.push(await db.stockRun.create({ data: { ...base, status: "failed", error: READ_ONLY_MESSAGE, finishedAt: new Date() } }));
      continue;
    }
    const run = await db.stockRun.create({ data: base });
    started.push(run);
    jobs.push((async () => {
      const done = await planFor(getAdmin, target, got.vendors, rows, got.sup.deliveryTime, today);
      if (done.error) { await db.stockRun.update({ where: { id: run.id }, data: { status: "failed", error: done.error, finishedAt: new Date() } }); return; }
      await db.stockRun.update({ where: { id: run.id }, data: { counts: done.plan.counts } });
      if (onPlanned && !told) { told = true; const lists = shape(done.plan); await Promise.resolve(onPlanned({ notInList: lists.notInList, notInShopify: lists.notInShopify }, got.sup)).catch((e) => console.error("After-plan step failed", e?.message ?? e)); }
      await runOne(db, run.id, done);
    })().catch(async (e) => { await db.stockRun.update({ where: { id: run.id }, data: { status: "failed", error: e?.message ?? String(e), finishedAt: new Date() } }).catch(() => {}); }));
  }
  if (wait) await Promise.all(jobs);
  return { ok: true, runs: started.map((r) => r.id) };
}

/** The latest runs, newest first. A run still "running" after half an hour was cut off (the server restarted): it is marked so. */
export async function listRuns(db, shop, now = new Date()) {
  const rows = await db.stockRun.findMany({ where: { shop }, orderBy: { startedAt: "desc" }, take: 30 });
  const out = [];
  for (const r of rows) {
    let status = r.status;
    if (status === "running" && now - r.startedAt > STALE_MS) {
      status = "interrupted";
      await db.stockRun.update({ where: { id: r.id }, data: { status, finishedAt: now } });
    }
    out.push({ id: r.id, targetShop: r.targetShop, brand: r.brand, by: r.byName, status, counts: r.counts, result: r.result, error: r.error, startedAt: r.startedAt.toISOString(), finishedAt: r.finishedAt?.toISOString() ?? null });
  }
  return out;
}
