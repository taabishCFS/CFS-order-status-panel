// Creates the stock row when a status sends goods back to stock, on the same save as the status (old orderdetailadd_a.php):
//   FS    -> free stock. Received once per order line; added to the existing active row of the same brand and code, else a new row.
//   SBTS / DISP / SCRAP -> a new row of that type, quantity of the whole line.
// The page calls this BEFORE it saves the status and stops if it fails ("No status change was made for this item").
import { NOT_COLLECTED_STATUSES, receiveNote, sameCode } from "./stock-return.rules.js";

const variantName = (l) => (l.variantTitle ? `${l.title} (${l.variantTitle})` : l.title);

/** @returns {Promise<{ ok: true, created: number, merged: number, skipped: number } | { ok: false, error: string, message?: string }>} */
export async function recordReturnedStock(db, { shop, orderId, request, actor, now = new Date() }) {
  const order = await db.order.findFirst({ where: { shop, orderId }, select: { name: true } });
  if (!order) return { ok: false, error: "no_order" };
  const lines = await db.orderLine.findMany({ where: { shop, orderId, lineId: { in: request.lineIds }, quantity: { gt: 0 } } });
  if (lines.length !== request.lineIds.length) return { ok: false, error: "no_lines" };
  for (const l of lines) {
    if (!String(l.vendor ?? "").trim()) return { ok: false, error: "no_brand", message: `${variantName(l)} has no brand (vendor), so its stock cannot be recorded.` };
    if (!String(l.sku ?? "").trim()) return { ok: false, error: "no_code", message: `${variantName(l)} has no product code (SKU), so its stock cannot be recorded.` };
  }
  const operator = actor?.name ?? "";
  const collection = NOT_COLLECTED_STATUSES.includes(request.statusId) ? "not_collected" : null;
  const out = { ok: true, created: 0, merged: 0, skipped: 0 };

  for (const line of lines) {
    const brand = String(line.vendor).trim();
    const code = String(line.sku).trim();
    if (request.itemType === "freeStock") {
      // A source line is received once, even after its stock has been given to an order.
      const prior = await db.freeStock.findFirst({ where: { shop, itemType: "freeStock", sourceLineId: line.lineId }, select: { id: true } });
      if (prior) { out.skipped++; continue; }
      const note = receiveNote({ lineId: line.lineId, orderName: order.name, qty: line.quantity, at: now, operator, remarks: request.remarks });
      const same = (await db.freeStock.findMany({ where: { shop, itemType: "freeStock", brand, isActive: true }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] })).find((r) => sameCode(r.productCode, code));
      if (same) {
        const history = `${same.sourceOrder ? `${same.sourceOrder}|` : ""}${order.name}-${line.quantity}`;
        await db.freeStock.update({ where: { id: same.id }, data: { qty: { increment: line.quantity }, sourceOrder: history, remarks: `${same.remarks ? `${same.remarks.replace(/\s+$/, "")}\n` : ""}${note}`, sourceLineId: same.sourceLineId ?? line.lineId } });
        out.merged++;
      } else {
        await db.freeStock.create({ data: { shop, itemType: "freeStock", sourceOrder: `${order.name}-${line.quantity}`, brand, productName: variantName(line), productCode: code, qty: line.quantity, remarks: note, collection, sourceLineId: line.lineId, addedById: actor?.id ?? null, addedByName: operator || null } });
        out.created++;
      }
    } else {
      await db.freeStock.create({
        data: {
          shop, itemType: request.itemType, sourceOrder: order.name, brand, productName: variantName(line), productCode: code, qty: line.quantity,
          warehouseCode: request.action === "SBTS" ? null : request.warehouseCode || order.name,
          rma: request.rma || null, creditFoc: request.creditFoc || null, remarks: request.remarks || null, collection, sourceLineId: line.lineId,
          addedById: actor?.id ?? null, addedByName: operator || null,
        },
      });
      out.created++;
    }
  }
  return out;
}
