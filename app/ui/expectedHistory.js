// The old "Expected/Delivery History" table: one row per item each time its expected date was saved, it was booked or rescheduled,
// or the delivery was confirmed or declined. Newest last, as on the old page.
const dmy = (value) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value ?? "");
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "---";
};

const booked = (h) => `DeliveryBooked=${h.partner}${h.driverName ? `=Driver:${h.driverName}` : ""}${h.vanName ? `=VAN:${h.vanName}` : ""}${h.drop != null ? `=Drop:${h.drop}` : ""}${h.amPm ? `=AmPm:${h.amPm}` : ""}`;
// Partner notes ("marked") are not in the old table.
const BOOKING = { booked, prebooked: booked, rescheduled: () => "Rescheduled", customer_scheduled: () => "Customer Requested Date" };

/** history: the order's status history entries; bookings: the delivery history rows; lines: the order's items. */
export function expectedHistoryRows(history, bookings, lines) {
  const byId = new Map(lines.map((l) => [l.id, l]));
  const rows = [];
  const add = (key, at, lineId, status, operator, expected, delivery, tone) => {
    const line = byId.get(lineId);
    rows.push({ id: key, at, status, tone, code: line?.sku || "---", item: line?.title ?? "Item removed", expected: dmy(expected), delivery: dmy(delivery), operator: operator ?? "" });
  };
  for (const entry of history) {
    if (entry.scope === "expected-date") for (const v of entry.values ?? []) add(`${entry.id}-${v.target}`, entry.at, v.target, "Expected Date Mail", entry.by?.name, v.to, null);
    if (entry.scope === "delivery") {
      for (const v of entry.values ?? []) {
        const approved = v.to === "confirmed";
        add(`${entry.id}-${v.target}`, entry.at, v.target, approved ? "DeliveryApproved" : "DeliveryDeclined", entry.by?.name, null, entry.at, approved ? "green" : "#f00");
      }
    }
  }
  for (const h of bookings) if (BOOKING[h.action]) add(h.id, h.createdAt, h.lineId, BOOKING[h.action](h), h.actorName, null, h.action === "rescheduled" ? null : h.date);
  return rows.sort((a, b) => new Date(a.at) - new Date(b.at));
}
