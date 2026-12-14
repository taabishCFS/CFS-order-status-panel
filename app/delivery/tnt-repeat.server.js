// A product code that was marked FedEx before is marked FedEx again when it is ordered again (admin answers to questions 46 and 48).
// Only the carrier mark is made (the line leaves the Book Delivery list, like the Mark FedEx button); staff can still change it by hand.
export const FedEx = "FedEx";
export const AUTO_NAME = "FedEx repeat (automatic)";
const CHUNK = 5000;

/** Marks the new order's unbooked lines FedEx when the same product code is marked FedEx on another order. Returns how many lines. */
export async function markRepeatTnt(db, { shop, orderId }) {
  const lines = await db.orderLine.findMany({ where: { shop, orderId, quantity: { gt: 0 } } });
  const booked = new Set((await db.deliveryBooking.findMany({ where: { shop, orderId }, select: { lineId: true } })).map((b) => b.lineId));
  const fresh = lines.filter((l) => String(l.sku ?? "").trim() && !booked.has(l.lineId));
  if (fresh.length === 0) return 0;

  const skus = [...new Set(fresh.map((l) => l.sku))];
  const others = await db.orderLine.findMany({ where: { shop, sku: { in: skus }, orderId: { not: orderId } }, select: { lineId: true, sku: true } });
  const skuOf = new Map(others.map((l) => [l.lineId, l.sku]));
  const tntSkus = new Set();
  const ids = [...skuOf.keys()];
  for (let i = 0; i < ids.length; i += CHUNK) {
    for (const b of await db.deliveryBooking.findMany({ where: { shop, partner: FedEx, lineId: { in: ids.slice(i, i + CHUNK) } }, select: { lineId: true } })) tntSkus.add(skuOf.get(b.lineId));
  }

  let marked = 0;
  for (const l of fresh) {
    if (!tntSkus.has(l.sku)) continue;
    const data = { orderId, partner: FedEx, date: null, vanId: null, driverId: null, drop: null, amPm: null, prebook: false, emailed: false, bookedByName: AUTO_NAME };
    await db.deliveryBooking.upsert({ where: { shop_lineId: { shop, lineId: l.lineId } }, create: { shop, lineId: l.lineId, ...data }, update: data });
    await db.deliveryHistory.create({ data: { shop, orderId, lineId: l.lineId, action: "marked", partner: FedEx, actorName: AUTO_NAME } });
    marked += 1;
  }
  return marked;
}
