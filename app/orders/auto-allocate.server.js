// The two automatic stock jobs (old cronAllocateFreeStockOrders.php and cronAllocateContainerOrders.php), run from a timer.
// Stock is given with the same functions staff use on the order page; the line status is saved in the order's status record and history
// exactly like a staff change, under the name "FreeStock Auto" or "Container Auto".
import { applyChange } from "../../extensions/cfs-order-status/src/state";
import { archiveEntries } from "../../extensions/cfs-order-status/src/archive";
import { commitChange } from "../../extensions/cfs-order-status/src/save";
import { loadState, saveState } from "../../extensions/cfs-order-status/src/store";
import statuses from "../../extensions/cfs-order-status/src/statuses.json";
import { fetchOrder } from "./fetch-order.server";
import { mapOrder } from "./map-order";
import { upsertOrder } from "./mirror.server";
import { allocateStock } from "./free-stock-allocation.server.js";
import { containerBrandsOf } from "./stock-brand.server.js";
import { allocateContainerStock } from "./container-allocation.server.js";
import { warehouseCodeOf } from "./free-stock-rules.js";
import { AUTO_ACTOR_CONTAINER, AUTO_ACTOR_FREE, containerLineEligible, freeLineEligible, isPastOrToday, planContainerLine, planFreeStock, CONTAINER_ELIGIBLE, FREE_ELIGIBLE, FIRST_STATUS } from "./auto-allocate-rules.js";

const LINE_LIMIT = 5000;
const todayUk = (now) => now.toLocaleDateString("en-CA", { timeZone: "Europe/London" });
const code = (s) => String(s ?? "").trim().replace(/[\s,]+$/, "").replace(/\s+/g, " ").toLowerCase();
const viaGraphql = (graphql) => async (_url, init) => {
  const { query, variables } = JSON.parse(init.body);
  return graphql(query, { variables });
};
const labelOf = (id) => statuses.find((s) => s.id === id);

/** Saves new statuses on some lines of one order (one history entry per line, with the reason). Retries once if someone changed the order meanwhile. */
export async function writeLineStatuses(db, { shop, graphql, orderId, changes, actor, deps = {} }) {
  const fetchFn = viaGraphql(graphql);
  const load = deps.load ?? ((id) => loadState(id, fetchFn));
  const commit = deps.commit ?? ((id, current, next, digest) => commitChange(id, current, next, digest, { archive: (i, entries) => archiveEntries(i, entries, fetchFn), save: (i, state, d) => saveState(i, state, d, fetchFn) }));
  const sync = deps.sync ?? (async (id) => upsertOrder(db, mapOrder(shop, await fetchOrder(graphql, id))));
  const now = deps.now ?? (() => new Date().toISOString());
  const newId = deps.newId ?? (() => `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
  for (let attempt = 0; attempt < 2; attempt++) {
    const loaded = await load(orderId);
    const current = await db.orderLine.findMany({ where: { shop, orderId, quantity: { gt: 0 } }, select: { lineId: true } });
    const allLineIds = current.map((l) => l.lineId);
    let next = loaded.state;
    let any = false;
    for (const c of changes) {
      if (next.lines?.[c.lineId]?.statusId === c.statusId) continue; // already there: no repeat entry
      const entryId = newId();
      next = applyChange(next, { scope: "lines", lineIds: [c.lineId], status: labelOf(c.statusId), actor, allLineIds, now: now(), entryId });
      next = { ...next, history: next.history.map((e) => (e.id === entryId ? { ...e, note: c.reason } : e)) };
      any = true;
    }
    if (!any) return { ok: true, changed: 0 };
    const saved = await commit(orderId, loaded.state, next, loaded.digest);
    if (saved.ok) { await sync(orderId); return { ok: true, changed: changes.length }; }
    if (saved.reason !== "stale" || attempt === 1) return { ok: false, message: saved.message };
  }
  return { ok: false, message: "could not save" };
}

const AUTO_ACTOR_NEW = { id: null, name: "New Order", source: "self-declared" };

/** A new order: every line that has no status yet gets Payment Process (1), as in the old system. Returns how many lines. */
export async function giveFirstStatus(db, { shop, graphql, orderId, deps = {} }) {
  const lines = await db.orderLine.findMany({ where: { shop, orderId, quantity: { gt: 0 }, lineStatusId: null }, select: { lineId: true } });
  if (lines.length === 0) return 0;
  const changes = lines.map((l) => ({ lineId: l.lineId, statusId: FIRST_STATUS, reason: "New order: first status" }));
  const r = await writeLineStatuses(db, { shop, graphql, orderId, changes, actor: AUTO_ACTOR_NEW, deps });
  if (!r.ok) throw new Error(r.message);
  return lines.length;
}

async function nameMap(db, shop, orderIds) {
  const orders = await db.order.findMany({ where: { shop, orderId: { in: orderIds }, cancelledAt: null }, select: { orderId: true, name: true, createdAt: true } });
  return new Map(orders.map((o) => [o.orderId, o]));
}

/** Free stock job. Returns a summary { looked, allocated, partial, done, nostock, errors: [...] }. */
export async function runFreeStockJob(db, { shop, graphql, dryRun = false, orderIds = null, deps = {} }) {
  const out = { job: "free stock", looked: 0, allocated: 0, partial: 0, done: 0, nostock: 0, errors: [], lines: [] };
  const lines = await db.orderLine.findMany({ where: { shop, quantity: { gt: 0 }, lineStatusId: { in: FREE_ELIGIBLE }, sku: { not: null }, ...(orderIds ? { orderId: { in: orderIds } } : {}) }, take: LINE_LIMIT });
  const orders = await nameMap(db, shop, [...new Set(lines.map((l) => l.orderId))]);
  const brands = await containerBrandsOf(db, shop);
  const todo = lines.filter((l) => orders.has(l.orderId) && freeLineEligible(l, orders.get(l.orderId).name, brands))
    .sort((a, b) => new Date(orders.get(b.orderId).createdAt) - new Date(orders.get(a.orderId).createdAt));
  out.looked = todo.length;
  if (!todo.length) return out;
  const given = await db.freeStockAllocation.findMany({ where: { shop, lineId: { in: todo.map((l) => l.lineId) } }, select: { lineId: true, qty: true } });
  const givenBy = new Map();
  for (const g of given) givenBy.set(g.lineId, (givenBy.get(g.lineId) ?? 0) + g.qty);
  const stockRows = await db.freeStock.findMany({ where: { shop, qty: { gt: 0 }, itemType: "freeStock", isActive: true }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] });
  const stockOf = (sku) => stockRows.filter((s) => s.qty > 0 && code(s.productCode) === code(sku)).map((s) => ({ id: s.id, qty: s.qty, brand: s.brand, whs: warehouseCodeOf(s) }));
  const perOrder = new Map();
  for (const line of todo) {
    const plan = planFreeStock(line, givenBy.get(line.lineId) ?? 0, stockOf(line.sku));
    const name = orders.get(line.orderId).name;
    if (plan.kind === "nostock") { out.nostock++; continue; }
    if (plan.kind === "done") { out.done++; if (plan.skip) continue; }
    let failed = null;
    if (plan.kind === "give" && !dryRun) {
      for (const p of plan.pieces) {
        const r = await allocateStock(db, { shop, orderId: line.orderId, lineId: line.lineId, freeStockId: p.stockId, qty: p.qty, actor: AUTO_ACTOR_FREE });
        if (!r.ok) { failed = r.error; break; }
        const row = stockRows.find((s) => s.id === p.stockId);
        if (row) row.qty -= p.qty;
      }
    } else if (plan.kind === "give") for (const p of plan.pieces) { const row = stockRows.find((s) => s.id === p.stockId); if (row) row.qty -= p.qty; }
    if (failed) { out.errors.push(`${name}: could not allocate (${failed})`); continue; }
    if (plan.kind === "give") plan.status === 43 ? out.allocated++ : out.partial++;
    out.lines.push({ order: name, sku: line.sku, status: plan.status, reason: plan.reason });
    perOrder.set(line.orderId, [...(perOrder.get(line.orderId) ?? []), { lineId: line.lineId, statusId: plan.status, reason: plan.reason }]);
  }
  if (!dryRun) await writeStatuses(db, { shop, graphql, perOrder, orders, actor: AUTO_ACTOR_FREE, out, deps });
  return out;
}

/** Container job (HUMZ only). Same summary shape. */
export async function runContainerJob(db, { shop, graphql, now = new Date(), dryRun = false, orderIds = null, deps = {} }) {
  const out = { job: "container", looked: 0, allocated: 0, partial: 0, done: 0, nostock: 0, errors: [], lines: [] };
  const today = todayUk(now);
  const lines = await db.orderLine.findMany({ where: { shop, quantity: { gt: 0 }, lineStatusId: { in: CONTAINER_ELIGIBLE }, sku: { not: null }, ...(orderIds ? { orderId: { in: orderIds } } : {}) }, take: LINE_LIMIT });
  const orders = await nameMap(db, shop, [...new Set(lines.map((l) => l.orderId))]);
  const brands = await containerBrandsOf(db, shop);
  const todo = lines.filter((l) => orders.has(l.orderId) && containerLineEligible(l, orders.get(l.orderId).name, brands))
    .sort((a, b) => new Date(orders.get(b.orderId).createdAt) - new Date(orders.get(a.orderId).createdAt));
  out.looked = todo.length;
  if (!todo.length) return out;
  const allocs = await db.containerAllocation.findMany({ where: { shop, lineId: { in: todo.map((l) => l.lineId) } }, include: { containerStock: true } });
  const stockRows = await db.containerStock.findMany({ where: { shop, qty: { gt: 0 } }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] });
  const containersOf = (sku) => stockRows.filter((s) => s.qty > 0 && code(s.productCode) === code(sku)).map((s) => ({ id: s.id, qty: s.qty, expectedDate: s.expectedDate, containerNo: s.containerNo, createdAt: s.createdAt }));
  const perOrder = new Map();
  for (const line of todo) {
    const mine = allocs.filter((a) => a.lineId === line.lineId);
    const already = mine.reduce((s, a) => s + a.qty, 0);
    const earlier = { past: mine.filter((a) => isPastOrToday(a.containerStock?.expectedDate, today)).length, future: mine.filter((a) => !isPastOrToday(a.containerStock?.expectedDate, today)).length };
    const plan = planContainerLine(line, already, earlier, containersOf(line.sku), today);
    const name = orders.get(line.orderId).name;
    if (plan.kind === "mapped") { out.done++; continue; }
    let failed = null;
    for (const p of plan.pieces) {
      if (!dryRun) {
        const r = await allocateContainerStock(db, { shop, orderId: line.orderId, lineId: line.lineId, containerStockId: p.containerStockId, qty: p.qty, actor: AUTO_ACTOR_CONTAINER });
        if (!r.ok) { failed = r.error; break; }
      }
      const row = stockRows.find((s) => s.id === p.containerStockId);
      if (row) row.qty -= p.qty;
    }
    if (failed) { out.errors.push(`${name}: could not allocate (${failed})`); continue; }
    if (plan.status === 57) out.nostock++; else if (plan.short > 0 || plan.status === 5) out.partial++; else out.allocated++;
    out.lines.push({ order: name, sku: line.sku, status: plan.status, reason: plan.reason });
    perOrder.set(line.orderId, [...(perOrder.get(line.orderId) ?? []), { lineId: line.lineId, statusId: plan.status, reason: plan.reason }]);
  }
  if (!dryRun) await writeStatuses(db, { shop, graphql, perOrder, orders, actor: AUTO_ACTOR_CONTAINER, out, deps });
  return out;
}

async function writeStatuses(db, { shop, graphql, perOrder, orders, actor, out, deps }) {
  for (const [orderId, changes] of perOrder) {
    try {
      const r = await writeLineStatuses(db, { shop, graphql, orderId, changes, actor, deps });
      if (!r.ok) out.errors.push(`${orders.get(orderId)?.name ?? orderId}: status not saved (${r.message})`);
    } catch (e) {
      out.errors.push(`${orders.get(orderId)?.name ?? orderId}: status not saved (${e instanceof Error ? e.message : e})`);
    }
  }
}

let running = false;
/** Both jobs for one shop (or only for `orderIds`, which is what Process Order does for the order just processed). Only one run at a time (a second call while one is running is told so). */
export async function runAutoAllocation(db, { shop, graphql, dryRun = false, now = new Date(), orderIds = null, deps = {} }) {
  if (running) return { skipped: "already running" };
  running = true;
  try {
    const free = await runFreeStockJob(db, { shop, graphql, dryRun, orderIds, deps });
    const container = await runContainerJob(db, { shop, graphql, dryRun, now, orderIds, deps });
    return { shop, dryRun, at: now.toISOString(), jobs: [free, container] };
  } finally {
    running = false;
  }
}
