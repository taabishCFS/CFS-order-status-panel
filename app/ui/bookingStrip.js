// The line under each product on the order page that shows how it is booked, like the old order details page:
//   CFS own van:   truck icon, date, "VAN 1", "DROP1", driver, and a green "C" with the date when the customer confirmed
//   any carrier:   just the partner name (FedEx, FUR DECO, PALLET ...)
const dmyOf = (iso) => (iso ? iso.split("-").reverse().join("/") : "");
const dmyFromStamp = (at) => {
  if (!at) return "";
  const d = new Date(at);
  return Number.isNaN(d.getTime()) ? "" : `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${d.getUTCFullYear()}`;
};

/** What to draw for one line, or null when it is not booked. */
export function bookingStrip(booking, deliveryStamp) {
  // A delivery that is not booked (never, or rescheduled) shows nothing, even if an old confirmed answer is still stored.
  if (!booking) return null;
  const confirmed = deliveryStamp?.outcome === "confirmed" ? { date: dmyFromStamp(deliveryStamp.at) } : null;
  // As soon as a delivery is booked the old page shows "Customer Requested Date": the date the customer chose, else the booked date
  // (a customer who agreed by phone never picked one).
  const asked = booking?.requestedDate || booking?.date;
  const requested = asked ? { requested: dmyOf(asked) } : {};
  if (booking && booking.partner && booking.partner !== "CFS") return { kind: "carrier", name: booking.partner.toUpperCase(), ...requested, confirmed };
  return {
    kind: "own",
    ...requested,
    date: dmyOf(booking?.date),
    van: booking?.vanName ? booking.vanName.toUpperCase() : "",
    drop: booking?.drop ? `DROP${booking.drop}` : "",
    driver: booking?.driverName ? booking.driverName.toUpperCase() : "",
    confirmed,
  };
}

/** The "Delivery date" column: the booked date, with "(Declined)" when the customer declined it. "Not set" when nothing is booked. */
export function deliveryDateText(booking, outcome) {
  const date = dmyOf(booking?.date);
  if (!date) return outcome === "declined" ? "Declined" : "Not set";
  return outcome === "declined" ? `${date} (Declined)` : date;
}
