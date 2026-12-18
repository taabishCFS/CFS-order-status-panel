// Supplier Outstanding Summary (legacy PLA/suppliersOutstandingPanel.php, Downloads menu): what we still owe suppliers for the lines of orders
// placed in the dates chosen, whose supplier invoice is not marked paid. Three views: the lines (data), the same totalled by status and by brand.
// A line counts when its status is one of the owing statuses (a pro-forma brand leaves out Stocked, Completed and Delivered, as the old page did),
// the order is not cancelled, its code is not a Urban Deco (CFSUD) one, and its cost is above zero. Cost is the Shopify cost as on Pay To Supplier.
// Not carried over: the old page's Payment Days / Payment Due columns (the app does not store supplier payment days) and its empty "Bifurcation" view.
import statuses from "../../extensions/cfs-order-status/src/statuses.json" with { type: "json" };
import { rowsFor } from "./pay-supplier.server.js";

export const VIEWS = ["data", "reports"];
export const OWING_STATUS_IDS = [1, 3, 4, 6, 10, 12, 14, 35, 36, 57];
const PROFORMA_SKIPS = [4, 6, 14];
const MAX_LINES = 5000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const validDate = (d) => typeof d === "string" && DATE.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`));
const ukYesterday = () => new Date(Date.now() - 86400000).toLocaleDateString("en-CA", { timeZone: "Europe/London" });
const LABEL = new Map(statuses.map((s) => [s.id, s.label]));

export function parseOutstandingParams(search, yesterday = ukYesterday()) {
  let from = validDate(search.get("from")) ? search.get("from") : yesterday;
  let to = validDate(search.get("to")) ? search.get("to") : yesterday;
  if (from > to) [from, to] = [to, from];
  const status = Number(search.get("status"));
  return { from, to, view: VIEWS.includes(search.get("view")) ? search.get("view") : "data", status: OWING_STATUS_IDS.includes(status) ? status : null, brand: (search.get("brand") ?? "").trim().slice(0, 200) };
}

/** Is this line still owed, for a brand paid on these terms? */
export const owing = (terms, statusId) => OWING_STATUS_IDS.includes(statusId) && !(terms === "proforma" && PROFORMA_SKIPS.includes(statusId));

/** Rows (with `finalMinor`) to { rows, byStatus, byBrand, totalMinor }; only lines with a cost above zero and a brand count. */
export function summarise(rows, p) {
  const counted = rows.filter((r) => (r.finalMinor ?? 0) > 0 && r.brand);
  const total = (list, key) => {
    const by = new Map();
    for (const r of list) by.set(key(r), (by.get(key(r)) ?? 0) + r.finalMinor);
    return by;
  };
  const byStatus = [...total(counted, (r) => r.statusId).entries()].map(([id, amountMinor]) => ({ statusId: id, status: LABEL.get(id) ?? String(id), amountMinor })).sort((a, b) => a.status.localeCompare(b.status));
  const byBrand = [...total(counted, (r) => r.brand).entries()].map(([brand, amountMinor]) => ({ brand, amountMinor })).sort((a, b) => a.brand.localeCompare(b.brand));
  const shown = counted.filter((r) => (!p.status || r.statusId === p.status) && (!p.brand || r.brand === p.brand));
  return { rows: p.view === "data" ? shown : [], byStatus: p.view === "reports" ? byStatus : [], byBrand: p.view === "reports" ? byBrand : [], totalMinor: shown.reduce((s, r) => s + r.finalMinor, 0), count: shown.length };
}

export async function supplierOutstanding(db, graphql, shop, p) {
  const range = { gte: new Date(`${p.from}T00:00:00.000Z`), lte: new Date(`${p.to}T23:59:59.999Z`) };
  const [paid, termRows] = await Promise.all([db.lineSupplierInvoice.findMany({ where: { shop, paid: true }, select: { lineId: true } }), db.brandTerms.findMany({ where: { shop } })]);
  const paidIds = new Set(paid.map((i) => i.lineId));
  const terms = new Map(termRows.map((r) => [r.brand, r.terms]));
  const found = await db.orderLine.findMany({
    where: { shop, quantity: { gt: 0 }, orderCreatedAt: range, lineStatusId: { in: OWING_STATUS_IDS }, NOT: { sku: { contains: "CFSUD", mode: "insensitive" } } },
    orderBy: [{ orderCreatedAt: "desc" }, { lineId: "asc" }],
    take: MAX_LINES,
  });
  const orders = found.length ? await db.order.findMany({ where: { shop, orderId: { in: [...new Set(found.map((l) => l.orderId))] } }, select: { orderId: true, name: true, cancelledAt: true } }) : [];
  const orderOf = new Map(orders.map((o) => [o.orderId, o]));
  const eligible = found.filter((l) => {
    const o = orderOf.get(l.orderId);
    return o && !o.cancelledAt && !paidIds.has(l.lineId) && owing(terms.get(l.vendor ?? ""), l.lineStatusId);
  });
  const { rows, costLookup } = await rowsFor(db, graphql, shop, eligible, orderOf);
  const byId = new Map(eligible.map((l) => [l.lineId, l]));
  const full = rows.map((r) => ({ ...r, terms: terms.get(r.brand) === "proforma" ? "proforma" : "credit", expectedDate: byId.get(r.lineId)?.expectedDate ?? "", deliveryDate: byId.get(r.lineId)?.completedDate ?? "" }));
  return { from: p.from, to: p.to, view: p.view, ...summarise(full, p), brands: [...new Set(full.map((r) => r.brand).filter(Boolean))].sort((a, b) => a.localeCompare(b)), costLookup, capped: found.length === MAX_LINES };
}
