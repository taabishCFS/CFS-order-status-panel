// Clearance Ordered Items (legacy clearanceOrderedItems.inc, Stock menu): every ordered item whose name contains "Clearance".
// By default only the open ones: Completed, Cancelled, Deleted, Order Failed and Awaiting Payment are left out, as on the old page.
import statuses from "../../extensions/cfs-order-status/src/statuses.json" with { type: "json" };
import { isStoreOrder, loadStorePayments } from "./store-payments.server.js";
import { lookupCosts } from "./export-query.server.js";

const LABEL = new Map(statuses.map((x) => [x.id, x.label]));
export const PAGE_SIZE = 50;
export const MAX_ALL = 5000;
export const CLOSED = [6, 7, 9, 32, 50];
export const STORE = "__store";

/** Reads ?brand=&status=&q=&page=&all=1. brand: "" every brand, "__store" store orders, else a vendor. status: "" open, "all", or a status id. */
export function parseClearanceParams(sp) {
  const raw = (sp.get("status") ?? "").trim();
  const id = Number(raw);
  const page = Number(sp.get("page"));
  return {
    brand: (sp.get("brand") ?? "").trim().slice(0, 100),
    status: raw === "all" ? "all" : Number.isInteger(id) && id > 0 && LABEL.has(id) ? id : "",
    q: (sp.get("q") ?? "").trim().replace(/^#/, "").slice(0, 50),
    page: Number.isInteger(page) && page >= 1 ? Math.min(page, 100000) : 1,
    all: sp.get("all") === "1",
  };
}

function lineWhere(shop, p) {
  const and = [{ shop }, { title: { contains: "clearance", mode: "insensitive" } }];
  if (p.status === "") and.push({ OR: [{ lineStatusId: null }, { lineStatusId: { notIn: CLOSED } }] });
  else if (p.status !== "all") and.push({ lineStatusId: p.status });
  if (p.brand && p.brand !== STORE) and.push({ vendor: { equals: p.brand, mode: "insensitive" } });
  return { AND: and };
}

/** Every matching item, newest order first: [{ line, order }]. */
async function matching(db, shop, p) {
  const lines = await db.orderLine.findMany({
    where: lineWhere(shop, p),
    select: { lineId: true, orderId: true, title: true, sku: true, vendor: true, variantId: true, variantTitle: true, quantity: true, priceMinor: true, discountMinor: true, lineStatusId: true, expectedDate: true },
  });
  const orders = lines.length
    ? await db.order.findMany({ where: { shop, orderId: { in: [...new Set(lines.map((l) => l.orderId))] } }, select: { orderId: true, name: true, createdAt: true, gateway: true, sourceName: true } })
    : [];
  const orderOf = new Map(orders.map((o) => [o.orderId, o]));
  const needle = p.q.toLowerCase();
  const names = await loadStorePayments(db, shop);
  return lines
    .map((line) => { const order = orderOf.get(line.orderId); return { line, order, store: order ? isStoreOrder(order, names) : false }; })
    .filter(({ order, store }) => order && (!needle || order.name.toLowerCase().includes(needle)) && (p.brand !== STORE || store))
    .sort((a, b) => b.order.createdAt - a.order.createdAt || a.order.name.localeCompare(b.order.name) || a.line.lineId.localeCompare(b.line.lineId));
}

/** { rows, total, page, pageCount, size, brands, capped } */
export async function listClearance(db, shop, p) {
  const found = await matching(db, shop, p);
  const total = found.length;
  const size = p.all ? MAX_ALL : PAGE_SIZE;
  const pageCount = Math.max(1, Math.ceil(total / size));
  const page = p.all ? 1 : Math.min(p.page, pageCount);
  const rows = found.slice((page - 1) * size, page * size).map(({ line: l, order: o, store }) => ({
    lineId: l.lineId,
    orderId: o.orderId,
    orderName: o.name,
    orderDate: o.createdAt,
    store,
    brand: l.vendor,
    product: l.title,
    options: l.variantTitle,
    sku: l.sku,
    quantity: l.quantity,
    expectedDate: l.expectedDate,
    statusId: l.lineStatusId,
  }));
  const brands = (await db.orderLine.findMany({ where: { shop, title: { contains: "clearance", mode: "insensitive" }, vendor: { not: null } }, select: { vendor: true }, distinct: ["vendor"] }))
    .map((b) => b.vendor.trim()).filter(Boolean);
  return {
    rows, total, page, pageCount, size,
    brands: [...new Map(brands.map((b) => [b.toLowerCase(), b])).values()].sort((a, b) => a.localeCompare(b)),
    capped: p.all && total > MAX_ALL,
  };
}

const cell = (v) => {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const ukDate = (d) => (d ? new Date(d).toLocaleDateString("en-GB", { timeZone: "Europe/London" }) : "");
const dmy = (d) => (d ? d.split("-").reverse().join("/") : "");
const pounds = (minor) => (minor === null || minor === undefined ? "" : (minor / 100).toFixed(2));

/** The CSV of every matching item, with Shopify's cost and range when they can be read. { csv, count, fileName, costLookup } */
export async function clearanceCsv(db, graphql, shop, p) {
  const found = (await matching(db, shop, p)).slice(0, MAX_ALL);
  let costs = new Map();
  let costLookup = "ok";
  try {
    costs = await lookupCosts(graphql, found.map(({ line }) => line.variantId));
  } catch {
    costLookup = "unavailable";
  }
  const head = ["Order Date", "Order Number", "Brand Name", "Range Name", "Product Name", "Options", "Product Code", "Exp. Delivery", "Sale Price", "Qty", "Total Price", "Cost Price", "Total Cost", "Order Status"];
  const body = found.map(({ line: l, order: o, store }) => {
    const c = costs.get(l.variantId);
    const cost = c?.costMinor ?? null;
    return [
      ukDate(o.createdAt), o.name, store ? "Store Orders" : l.vendor, c?.range ?? "", l.title, l.variantTitle, l.sku, dmy(l.expectedDate),
      pounds(l.priceMinor), l.quantity, pounds(l.priceMinor * l.quantity - l.discountMinor), pounds(cost), pounds(cost === null ? null : cost * l.quantity),
      l.lineStatusId ? LABEL.get(l.lineStatusId) ?? `Status ${l.lineStatusId}` : "",
    ];
  });
  const csv = `﻿${[head.join(","), ...body.map((r) => r.map(cell).join(","))].join("\r\n")}\r\n`;
  return { csv, count: body.length, fileName: "Clearance-Items.csv", costLookup };
}
