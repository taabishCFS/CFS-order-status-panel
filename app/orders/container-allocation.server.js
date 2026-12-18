// Giving container stock to an order line, and taking it back. Only this file changes ContainerStock.qty for an order.
// The vendor is shown as `brand` so the order screen can list free stock and container stock the same way.
// Like the legacy system: matched by product code (the line's SKU), the line's status is not changed.
import { isContainerBrand } from "./stock-brand.js";
import { containerBrandsOf } from "./stock-brand.server.js";
import { containerCodeOf, isOnWater, ukDate } from "./container-stock-rules.js";

const money = (minor) => (minor == null ? "" : (minor / 100).toFixed(2));

const shapeAllocation = (a, stock) => ({
  id: a.id,
  lineId: a.lineId,
  qty: a.qty,
  unitCost: money(a.unitCostMinor),
  addedByName: a.addedByName ?? null,
  createdAt: a.createdAt.toISOString(),
  brand: stock?.itemVendor ?? "",
  containerNo: stock?.containerNo ?? "",
  expectedDate: stock ? ukDate(stock.expectedDate) : "",
  productName: stock?.productName ?? "",
  productCode: stock?.productCode ?? "",
  warehouseCode: stock ? containerCodeOf(stock) : "",
});

const shapeOption = (r) => ({ id: r.id, brand: r.itemVendor, containerNo: r.containerNo, expectedDate: ukDate(r.expectedDate), onWater: isOnWater(r), productName: r.productName, productCode: r.productCode, warehouseCode: containerCodeOf(r), qty: r.qty, cost: money(r.costMinor) });

/** Remember an allocation that went back, so the order page can show it struck through. Never stops the stock going back. */
async function recordVoid(tx, { shop, orderId, lineId, qty, stock, reason }) {
  if (!tx.containerAllocationVoid) return;
  await tx.containerAllocationVoid.create({
    data: { shop, orderId, lineId, qty, containerNo: stock?.containerNo ?? "", itemVendor: stock?.itemVendor ?? "", productCode: stock?.productCode ?? "", warehouseCode: stock ? containerCodeOf(stock) : null, expectedDate: stock ? ukDate(stock.expectedDate) : null, reason },
  });
}

const sameCode = (a, b) => String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();

/**
 * For one order: what has been given to each line, and the container stock each line could be given.
 * Returns { allocations: [...], options: { [lineId]: [stock with qty left and the line's SKU as its product code] } }.
 */
export async function getOrderContainerStock(db, shop, orderId) {
  const [lines, allocations, voided, brands] = await Promise.all([
    db.orderLine.findMany({ where: { shop, orderId, quantity: { gt: 0 } }, select: { lineId: true, sku: true, vendor: true } }),
    db.containerAllocation.findMany({ where: { shop, orderId }, include: { containerStock: true }, orderBy: { createdAt: "asc" } }),
    db.containerAllocationVoid?.findMany({ where: { shop, orderId }, orderBy: { cancelledAt: "asc" } }) ?? [],
    containerBrandsOf(db, shop),
  ]);
  const skus = [...new Set(lines.map((l) => (l.sku ?? "").trim()).filter(Boolean))];
  const stock = skus.length
    ? await db.containerStock.findMany({ where: { shop, qty: { gt: 0 }, OR: skus.map((sku) => ({ productCode: { equals: sku, mode: "insensitive" } })) }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] })
    : [];
  const options = {};
  for (const line of lines) {
    if (!isContainerBrand(line.vendor, brands)) continue; // only container brands (Humz, Urban Deco, or as set on Brand terms) are in containers
    const matches = stock.filter((s) => sameCode(s.productCode, line.sku)).map(shapeOption);
    if (matches.length) options[line.lineId] = matches;
  }
  const cancelled = voided.map((v) => ({ id: v.id, lineId: v.lineId, qty: v.qty, brand: v.itemVendor, containerNo: v.containerNo, expectedDate: v.expectedDate ?? "", productCode: v.productCode, warehouseCode: v.warehouseCode ?? "", reason: v.reason, cancelledAt: v.cancelledAt.toISOString() }));
  return { allocations: allocations.map((a) => shapeAllocation(a, a.containerStock)), options, cancelled, containerBrands: [...brands] };
}

/**
 * Give `qty` of a stock item to an order line. Returns { ok: true } or { ok: false, error }:
 * "bad_request" (not a whole number from 1), "no_line", "no_stock", "no_match" (the stock's product code is not the line's SKU),
 * "not_enough" (less than that left in stock), "too_many_for_line" (more than the line ordered, counting what it already has).
 * The quantity left is checked and lowered in the same step, so two people cannot take the same stock.
 */
export async function allocateContainerStock(db, { shop, orderId, lineId, containerStockId, qty, actor }) {
  if (!Number.isInteger(qty) || qty < 1 || qty > 100000) return { ok: false, error: "bad_request" };
  const [line, order] = await Promise.all([
    db.orderLine.findFirst({ where: { shop, orderId, lineId } }),
    db.order.findFirst({ where: { shop, orderId }, select: { name: true } }),
  ]);
  if (!line || !order) return { ok: false, error: "no_line" };

  return db.$transaction(async (tx) => {
    const stock = await tx.containerStock.findFirst({ where: { id: containerStockId, shop } });
    if (!stock) return { ok: false, error: "no_stock" };
    if (!sameCode(stock.productCode, line.sku)) return { ok: false, error: "no_match" };
    if ((await tx.freeStockAllocation.count({ where: { shop, lineId } })) > 0) return { ok: false, error: "other_kind" }; // an item is either free stock or container stock
    const given = await tx.containerAllocation.findMany({ where: { shop, lineId }, select: { qty: true } });
    if (given.reduce((sum, a) => sum + a.qty, 0) + qty > line.quantity) return { ok: false, error: "too_many_for_line" };
    const taken = await tx.containerStock.updateMany({ where: { id: stock.id, shop, qty: { gte: qty } }, data: { qty: { decrement: qty } } });
    if (taken.count === 0) return { ok: false, error: "not_enough" };
    await tx.containerAllocation.create({
      data: { shop, containerStockId: stock.id, orderId, orderName: order.name, lineId, qty, unitCostMinor: stock.costMinor, addedById: actor?.id ?? null, addedByName: actor?.name ?? null },
    });
    return { ok: true };
  });
}

/** Take an allocation back: the quantity returns to the stock item. Returns { ok: true } or { ok: false, error: "not_found" }. */
export async function removeContainerAllocation(db, { shop, orderId, allocationId }) {
  if (typeof allocationId !== "string" || !allocationId) return { ok: false, error: "not_found" };
  return db.$transaction(async (tx) => {
    const found = await tx.containerAllocation.findFirst({ where: { id: allocationId, shop, orderId } });
    if (!found) return { ok: false, error: "not_found" };
    const gone = await tx.containerAllocation.deleteMany({ where: { id: found.id } });
    if (gone.count === 0) return { ok: false, error: "not_found" };
    const stock = await tx.containerStock.update({ where: { id: found.containerStockId }, data: { qty: { increment: found.qty } } });
    await recordVoid(tx, { shop, orderId, lineId: found.lineId, qty: found.qty, stock, reason: "taken_back" });
    return { ok: true };
  });
}

/** Orders each stock item was given to, for the Stock page: { [containerStockId]: ["#1038 x1", ...] }. */
export async function allocationsByContainer(db, shop, containerStockIds) {
  if (containerStockIds.length === 0) return {};
  const rows = await db.containerAllocation.findMany({ where: { shop, containerStockId: { in: containerStockIds } }, orderBy: { createdAt: "asc" } });
  const byStock = {};
  for (const r of rows) (byStock[r.containerStockId] ??= []).push(`${r.orderName} x${r.qty}`);
  return byStock;
}

/**
 * After an order changes in Shopify: give back container stock for anything cancelled. A line that is gone (cancelled order, removed item)
 * or ordered in a smaller quantity than was allocated gives the excess back to its container, newest allocation first.
 * Returns how many units went back.
 */
export async function releaseExcessContainerAllocations(db, { shop, orderId }) {
  return db.$transaction(async (tx) => {
    const [lines, allocations] = await Promise.all([
      tx.orderLine.findMany({ where: { shop, orderId }, select: { lineId: true, quantity: true } }),
      tx.containerAllocation.findMany({ where: { shop, orderId }, orderBy: { createdAt: "desc" } }),
    ]);
    const ordered = new Map(lines.map((l) => [l.lineId, l.quantity]));
    const given = new Map();
    for (const a of allocations) given.set(a.lineId, (given.get(a.lineId) ?? 0) + a.qty);
    let returned = 0;
    for (const a of allocations) {
      const excess = (given.get(a.lineId) ?? 0) - (ordered.get(a.lineId) ?? 0);
      if (excess <= 0) continue;
      const back = Math.min(a.qty, excess);
      if (back === a.qty) await tx.containerAllocation.deleteMany({ where: { id: a.id } });
      else await tx.containerAllocation.update({ where: { id: a.id }, data: { qty: { decrement: back } } });
      const stock = await tx.containerStock.update({ where: { id: a.containerStockId }, data: { qty: { increment: back } } });
      await recordVoid(tx, { shop, orderId, lineId: a.lineId, qty: back, stock, reason: "cancelled" });
      given.set(a.lineId, given.get(a.lineId) - back);
      returned += back;
    }
    return returned;
  });
}
