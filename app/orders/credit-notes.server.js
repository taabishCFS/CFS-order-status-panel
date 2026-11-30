// Credit Note (legacy creditNote.inc, Stock menu): order items a supplier owes a credit note for. A record is made when an item is set to
// Awaiting Credit Note with an amount (see mirror.server.js); here staff change the amount, mark credit notes received, and mark them used.
// As on the old page: only amounts above zero, Deleted items left out, and the pending total is what is neither received nor used.
import statuses from "../../extensions/cfs-order-status/src/statuses.json" with { type: "json" };
import { lookupCosts } from "./export-query.server.js";
import { poundsToMinor } from "./pay-supplier.server.js";

const LABEL = new Map(statuses.map((x) => [x.id, x.label]));
export const PAGE_SIZE = 50;
export const MAX_ALL = 5000;
export const DELETED = 9;
export const CREDIT_RECEIVED = 22;

/** Reads ?brand=&status=&q=&page=&all=1. */
export function parseCreditParams(sp) {
  const id = Number(sp.get("status"));
  const page = Number(sp.get("page"));
  return {
    brand: (sp.get("brand") ?? "").trim().slice(0, 100),
    status: Number.isInteger(id) && id > 0 ? id : null,
    q: (sp.get("q") ?? "").trim().replace(/^#/, "").slice(0, 80),
    page: Number.isInteger(page) && page >= 1 ? Math.min(page, 100000) : 1,
    all: sp.get("all") === "1",
  };
}

/** Every credit note with its order item, newest first. A line no longer on the order keeps its record (shown as removed). */
async function everyNote(db, shop) {
  const notes = await db.creditNote.findMany({ where: { shop, amountMinor: { gt: 0 } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }] });
  const lines = notes.length
    ? await db.orderLine.findMany({
      where: { shop, lineId: { in: notes.map((n) => n.lineId) } },
      select: { lineId: true, title: true, sku: true, vendor: true, variantId: true, variantTitle: true, quantity: true, lineStatusId: true },
    })
    : [];
  const lineOf = new Map(lines.map((l) => [l.lineId, l]));
  return notes
    .map((n) => ({ n, l: lineOf.get(n.lineId) ?? null }))
    .filter(({ l }) => l?.lineStatusId !== DELETED);
}

// Received when marked so, or when the item is already at Credit Note Received.
const isReceived = (n, l) => n.received || l?.lineStatusId === CREDIT_RECEIVED;

function matches({ n, l }, p) {
  if (p.brand && (l?.vendor ?? "").toLowerCase() !== p.brand.toLowerCase()) return false;
  if (p.status && l?.lineStatusId !== p.status) return false;
  if (p.q) {
    const needle = p.q.toLowerCase();
    if (![n.orderName.replace(/^#/, ""), l?.title, l?.sku, l?.vendor].some((v) => (v ?? "").toLowerCase().includes(needle))) return false;
  }
  return true;
}

const toRow = ({ n, l }, costs) => ({
  id: n.id,
  orderId: n.orderId,
  orderName: n.orderName,
  removed: !l,
  product: l?.title ?? null,
  options: l?.variantTitle ?? null,
  sku: l?.sku ?? null,
  brand: l?.vendor ?? null,
  quantity: l?.quantity ?? null,
  unitCostMinor: (l && costs.get(l.variantId)?.costMinor) ?? null,
  amountMinor: n.amountMinor,
  statusId: l?.lineStatusId ?? null,
  received: isReceived(n, l),
  receivedAt: n.receivedAt,
  receivedBy: n.receivedBy,
  used: n.used,
  usedBy: n.usedBy,
  updatedByName: n.updatedByName,
});

const countBy = (list, key) => {
  const m = new Map();
  for (const x of list) {
    const k = key(x);
    if (k !== null && k !== undefined && k !== "") m.set(k, (m.get(k) ?? 0) + 1);
  }
  return m;
};

/** { rows, total, page, pageCount, size, pendingMinor, brands: [{ brand, count }], statuses: [{ statusId, label, count }], capped, costLookup } */
export async function listCredits(db, graphql, shop, p) {
  const all = await everyNote(db, shop);
  const found = all.filter((x) => matches(x, p));
  const total = found.length;
  const size = p.all ? MAX_ALL : PAGE_SIZE;
  const pageCount = Math.max(1, Math.ceil(total / size));
  const page = p.all ? 1 : Math.min(p.page, pageCount);
  const shown = found.slice((page - 1) * size, page * size);
  let costs = new Map();
  let costLookup = "ok";
  try {
    costs = await lookupCosts(graphql, shown.map(({ l }) => l?.variantId));
  } catch {
    costLookup = "unavailable";
  }
  // As on the old page, each list's counts follow the other filter (and the search).
  const brands = countBy(all.filter((x) => matches(x, { ...p, brand: "" })), ({ l }) => l?.vendor?.trim());
  const sts = countBy(all.filter((x) => matches(x, { ...p, status: null })), ({ l }) => l?.lineStatusId);
  return {
    rows: shown.map((x) => toRow(x, costs)),
    total, page, pageCount, size,
    pendingMinor: found.filter(({ n, l }) => !isReceived(n, l) && !n.used).reduce((s, { n }) => s + n.amountMinor, 0),
    brands: [...brands].map(([brand, count]) => ({ brand, count })).sort((a, b) => a.brand.localeCompare(b.brand)),
    statuses: [...sts].map(([statusId, count]) => ({ statusId, label: LABEL.get(statusId) ?? `Status ${statusId}`, count })).sort((a, b) => a.label.localeCompare(b.label)),
    capped: p.all && total > MAX_ALL,
    costLookup,
  };
}

/** Checks a POST body: { id, amount } | { received: [ids] } | { used: id, value: bool }. { value } or { error }. */
export function readCreditChange(body) {
  if (Array.isArray(body?.received)) {
    const ids = [...new Set(body.received.map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 500);
    return ids.length ? { value: { kind: "received", ids } } : { error: "nothing_selected" };
  }
  if (body?.used !== undefined) {
    const id = Number(body.used);
    if (!Number.isInteger(id) || id <= 0 || typeof body.value !== "boolean") return { error: "bad_request" };
    return { value: { kind: "used", id, used: body.value } };
  }
  const id = Number(body?.id);
  if (!Number.isInteger(id) || id <= 0) return { error: "bad_request" };
  const minor = poundsToMinor(body?.amount);
  if (minor === undefined || minor === null) return { error: "bad_amount" };
  return { value: { kind: "amount", id, amountMinor: minor } };
}

/** Applies a checked change. { ok: true, count? } or { ok: false, error: "not_found" }. */
export async function changeCredit(db, shop, change, staff, now = new Date()) {
  if (change.kind === "received") {
    const r = await db.creditNote.updateMany({ where: { shop, id: { in: change.ids }, received: false }, data: { received: true, receivedAt: now, receivedBy: staff.name, updatedByName: staff.name } });
    return { ok: true, count: r.count };
  }
  const where = { shop, id: change.id };
  const found = await db.creditNote.findFirst({ where, select: { id: true } });
  if (!found) return { ok: false, error: "not_found" };
  const data = change.kind === "used"
    ? { used: change.used, usedAt: change.used ? now : null, usedBy: change.used ? staff.name : null, updatedByName: staff.name }
    : { amountMinor: change.amountMinor, updatedByName: staff.name };
  await db.creditNote.update({ where: { id: found.id }, data });
  return { ok: true };
}

const cell = (v) => {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const pounds = (minor) => (minor === null || minor === undefined ? "" : (minor / 100).toFixed(2));

/** The CSV of the whole filtered list. { csv, count, fileName } */
export async function creditsCsv(db, graphql, shop, p) {
  const list = await listCredits(db, graphql, shop, { ...p, all: true });
  const head = ["Order No.", "Item", "Options", "Code", "Brand", "Qty", "Unit Cost", "Credit Amount", "Order Status", "Credit Received?", "Received By", "Used?", "Last Updated By"];
  const body = list.rows.map((r) => [
    r.orderName, r.removed ? "(no longer on the order)" : r.product, r.options, r.sku, r.brand, r.quantity, pounds(r.unitCostMinor), pounds(r.amountMinor),
    r.statusId ? LABEL.get(r.statusId) ?? `Status ${r.statusId}` : "", r.received ? "Yes" : "No", r.receivedBy, r.used ? "Yes" : "No", r.updatedByName,
  ]);
  const csv = `﻿${[head.join(","), ...body.map((r) => r.map(cell).join(","))].join("\r\n")}\r\n`;
  return { csv, count: body.length, fileName: "Credit-Notes.csv" };
}
