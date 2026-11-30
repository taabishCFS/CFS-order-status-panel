// Reads the saved status record (the `$app:cfs_status` order metafield) into the few fields the order lists need.
// A bad or missing record never throws: lines simply have no status.
const empty = (unreadable) => ({ orderStatusId: null, lines: {}, unreadable });
const int = (v) => (Number.isInteger(v) ? v : null);
const text = (v) => (typeof v === "string" ? v : null);
const isObject = (v) => v && typeof v === "object" && !Array.isArray(v);
const isoDay = (v) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
// The UK calendar day of a timestamp, as YYYY-MM-DD; null when it is not a real time.
const ukDay = (v) => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? new Date(v).toLocaleDateString("en-CA", { timeZone: "Europe/London" }) : null);

export function readStatusState(value) {
  if (value == null) return empty(false);
  let state;
  try {
    state = JSON.parse(value);
  } catch {
    return empty(true);
  }
  if (!isObject(state) || !isObject(state.lines)) return empty(true);
  const lines = {};
  // A line can have an expected date or a delivery answer without ever having had a status, so read every line named anywhere.
  const ids = new Set([
    ...Object.keys(state.lines),
    ...Object.keys(isObject(state.expected) ? state.expected : {}),
    ...Object.keys(isObject(state.delivery) ? state.delivery : {}),
    ...Object.keys(isObject(state.supplierDelivered) ? state.supplierDelivered : {}),
  ]);
  for (const id of ids) {
    const stamp = state.lines[id];
    const delivery = state.delivery?.[id]?.outcome;
    lines[id] = {
      statusId: int(stamp?.statusId),
      expectedDate: text(state.expected?.[id]?.date),
      delivery: delivery === "confirmed" || delivery === "declined" ? delivery : null,
      stockedDate: isoDay(state.supplierDelivered?.[id]?.date),
      // The reason typed when the line was set to Cancelled (shown on Returned Items).
      cancelReason: stamp?.statusId === 7 ? text(stamp?.extras?.cancelReason) : null,
      // The day the line was set to Completed (Feedback Calling lists orders by it).
      completedDate: stamp?.statusId === 6 ? ukDay(stamp?.at) : null,
      // When the line was last given its status, and by whom (Service Issue Orders shows them for finished lines).
      statusAt: typeof stamp?.at === "string" && !Number.isNaN(Date.parse(stamp.at)) ? stamp.at : null,
      statusBy: text(stamp?.by?.name),
      // The remarks typed with Service Issue (status 15).
      serviceRemarks: stamp?.statusId === 15 ? text(stamp?.extras?.serviceRemarks) : null,
      // The supplier credit note amount typed with Awaiting Credit Note (status 21), as "125.50" (the Credit Note page keeps it).
      creditNoteAmount: stamp?.statusId === 21 && /^\d{1,7}(\.\d{1,2})?$/.test(text(stamp?.extras?.creditNoteAmount) ?? "") ? text(stamp.extras.creditNoteAmount) : null,
    };
  }
  return { orderStatusId: int(state.order?.statusId), lines, unreadable: false };
}
