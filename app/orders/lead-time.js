// The old system's expected date rule: order date plus the upper end of the product's delivery time ("2-4 Weeks" = 28 days).

/** Days for a delivery time such as "2-4 Weeks", "3 to 5 Days" or "Next Day", or null when it names none. */
export function leadDays(text) {
  const value = String(text ?? "").trim().toLowerCase();
  if (value === "next day" || value === "next day or day of choice") return 2;
  const found = /^(\d+)(?:\s*(?:-|–|to)\s*(\d+))?\s*(week|day)s?$/.exec(value);
  if (!found) return null;
  return Number(found[2] ?? found[1]) * (found[3] === "week" ? 7 : 1);
}

/** YYYY-MM-DD: the order's UK date plus the delivery time, or null. */
export function expectedDateFrom(orderedAt, text) {
  const days = leadDays(text);
  if (days === null) return null;
  const date = new Date(`${new Date(orderedAt).toLocaleDateString("en-CA", { timeZone: "Europe/London" })}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
