// The two automatic stock jobs, as plain rules (copied from cronAllocateFreeStockOrders.php and cronAllocateContainerOrders.php).
// Nothing here touches a database: each function takes what was read and says what to give and which status to set.
import { isContainerBrand } from "./stock-brand.js";

export const ST = { PAYMENT: 1, IN_PROGRESS: 3, ALLOCATED: 43, PART: 5, CONTAINER: 40, DUE_IN_STOCK: 57 };

// Free stock job: lines in these statuses are looked at (Payment Process, Order in Progress, Free Stock, Invoice Received, Due In Stock,
// Delayed, In Stock with Supplier, Part Order Delivered, Allocated From Stock, Part Order In Stock). Status 4 (In Stock) was removed in the old job.
export const FREE_ELIGIBLE = [1, 3, 51, 12, 57, 10, 35, 16, 43, 5];
// Container job: only Payment Process and Order in Progress.
export const CONTAINER_ELIGIBLE = [1, 3];
// Clearance is not a vendor: any vendor's item can be put on clearance after a customer cancels it. A clearance line is one whose name says
// "Clearance" (the same rule as the Clearance Ordered Items page). The old jobs matched such lines to free stock of any brand.
export const isClearanceLine = (line) => /clearance/i.test(line.title ?? "");
// The first status every line of a new order gets: Payment Process.
export const FIRST_STATUS = 1;

export const AUTO_ACTOR_FREE = { id: null, name: "FreeStock Auto", source: "self-declared" };
export const AUTO_ACTOR_CONTAINER = { id: null, name: "Container Auto", source: "self-declared" };

const norm = (s) => String(s ?? "").trim().replace(/[\s,]+$/, "").replace(/\s+/g, " ").toLowerCase();
const same = (a, b) => norm(a) === norm(b);
const orderNoOf = (name) => String(name ?? "").replace(/^#/, "").trim();

/** Lines the old jobs never look at: no product code, insurance lines, and return orders (numbers starting with R). */
export function baseEligible(line, orderName) {
  if (!norm(line.sku)) return false;
  if (/insurance/i.test(line.title ?? "")) return false;
  if (/^r/i.test(orderNoOf(orderName))) return false;
  return line.quantity > 0;
}
export const freeLineEligible = (line, orderName, brands) => baseEligible(line, orderName) && !isContainerBrand(line.vendor, brands) && FREE_ELIGIBLE.includes(line.lineStatusId);
export const containerLineEligible = (line, orderName, brands) => baseEligible(line, orderName) && isContainerBrand(line.vendor, brands) && !String(line.sku).includes("/") && CONTAINER_ELIGIBLE.includes(line.lineStatusId);

/** "FSS1575" must not match inside "FSS15756": the warehouse code has to stand alone in the title. */
export function whsInText(text, code) {
  const c = String(code ?? "").trim();
  if (!c) return false;
  return new RegExp(`(?<![A-Z0-9])${c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![A-Z0-9])`, "i").test(String(text ?? ""));
}

/**
 * Free stock for one line. line: { quantity, vendor, title, lineStatusId }; already: units already given; stock: active free stock of this
 * line's product code, oldest first, as { id, qty, brand, whs }.
 * Returns { kind: "done", status, skip } | { kind: "nostock" } | { kind: "give", pieces: [{ stockId, qty, source }], short, status, reason }.
 */
export function planFreeStock(line, already, stock) {
  const need = line.quantity - already;
  if (need <= 0) return { kind: "done", status: ST.ALLOCATED, skip: line.lineStatusId === ST.ALLOCATED, reason: "Already fully allocated, status confirmed" };
  // A clearance line takes the same product from any brand; every other line only takes its own brand's stock.
  const rows0 = isClearanceLine(line)
    ? stock.map((s) => ({ ...s, source: "clearance: any brand" }))
    : stock.filter((s) => same(s.brand, line.vendor)).map((s) => ({ ...s, source: "own brand" }));
  let rows = rows0;
  // The exact unit named in the line title (for example "- FSS15756") goes first, whatever its brand.
  const exact = stock.filter((s) => whsInText(line.title, s.whs)).map((s) => ({ ...s, source: "exact unit in title" }));
  if (exact.length) {
    const ids = new Set(exact.map((s) => s.id));
    rows = [...exact, ...rows.filter((s) => !ids.has(s.id))];
  }
  const pieces = [];
  let remaining = need;
  for (const s of rows) {
    if (remaining <= 0) break;
    const use = Math.min(remaining, s.qty);
    if (use <= 0) continue;
    pieces.push({ stockId: s.id, qty: use, source: s.source });
    remaining -= use;
  }
  if (pieces.length === 0) return { kind: "nostock" };
  const short = remaining;
  const given = need - remaining;
  const sources = [...new Set(pieces.map((p) => p.source))].join(", ");
  return {
    kind: "give",
    pieces,
    short,
    status: short > 0 ? ST.PART : ST.ALLOCATED,
    reason: short > 0 ? `Partial: ${given} allocated, ${short} still short (${sources})` : `Fully allocated from free stock (${sources})`,
  };
}

const dayOf = (d) => (d ? new Date(d).toLocaleDateString("en-CA", { timeZone: "Europe/London" }) : null);
/** A container with a date up to today has arrived (or arrives today); no date counts as later, as in the old job. */
export const isPastOrToday = (expectedDate, today) => { const d = dayOf(expectedDate); return d != null && d <= today; };

/**
 * Container stock for one HUMZ line. earlier: { past, future } counts of its existing allocations by container date; containers: this
 * product code's containers with stock left, as { id, qty, expectedDate, containerNo, createdAt }; today: YYYY-MM-DD (UK).
 * Returns { kind: "mapped" } | { kind: "give", pieces: [{ containerStockId, qty, past }], short, status, reason }.
 */
export function planContainerLine(line, already, earlier, containers, today) {
  if (already >= line.quantity) return { kind: "mapped" };
  const ordered = [...containers].sort((a, b) => {
    const pa = isPastOrToday(a.expectedDate, today) ? 0 : 1;
    const pb = isPastOrToday(b.expectedDate, today) ? 0 : 1;
    if (pa !== pb) return pa - pb;
    const da = dayOf(a.expectedDate) ?? "9999-12-31";
    const db = dayOf(b.expectedDate) ?? "9999-12-31";
    if (da !== db) return da < db ? -1 : 1;
    return (new Date(a.createdAt ?? 0) - new Date(b.createdAt ?? 0)) || String(a.id).localeCompare(String(b.id));
  });
  const pieces = [];
  let need = line.quantity - already;
  for (const c of ordered) {
    if (need <= 0) break;
    if (c.qty <= 0) continue;
    const use = Math.min(need, c.qty);
    pieces.push({ containerStockId: c.id, qty: use, past: isPastOrToday(c.expectedDate, today), containerNo: c.containerNo });
    need -= use;
  }
  const total = already + pieces.reduce((s, p) => s + p.qty, 0);
  const short = Math.max(0, line.quantity - total);
  const hasPast = earlier.past > 0 || pieces.some((p) => p.past);
  const hasFuture = earlier.future > 0 || pieces.some((p) => !p.past);
  let status;
  let reason;
  if (total <= 0) { status = ST.DUE_IN_STOCK; reason = "No stock in any container"; }
  else if (short > 0) { status = ST.PART; reason = "Partial allocation (short remains)"; }
  else if (hasPast && !hasFuture) { status = ST.ALLOCATED; reason = "All allocated from containers that have arrived"; }
  else if (!hasPast && hasFuture) { status = ST.CONTAINER; reason = "All allocated from containers still to arrive"; }
  else { status = ST.PART; reason = "Mixed allocation (arrived and still to arrive)"; }
  return { kind: "give", pieces, short, status, reason };
}
