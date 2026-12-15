// Goods sent back to stock by a status (the old order page: Cancelled, Collection/Free Stock, Exchange/Free Stock...
// with "Select FS / SBTS / DISP / SCRAP"). Pure rules, no database.

/** What the old dropdown's choices become in the stock list. */
export const ITEM_TYPE = { FS: "freeStock", SBTS: "SBTS", DISP: "Display", SCRAP: "Scrap" };

/** The old order page marked stock from these statuses as "not collected" (the goods are still with the customer). */
export const NOT_COLLECTED_STATUSES = [31, 33, 45, 48];

const clean = (v, max) => String(v ?? "").trim().slice(0, max);
const normCode = (v) => String(v ?? "").trim().replace(/[\s,]+$/, "").replace(/\s+/g, " ").toLowerCase();
export const sameCode = (a, b) => normCode(a) === normCode(b);

/** The request from the page: { ok, value } or { ok: false, error }. */
export function readStockReturn(body) {
  if (!body || typeof body !== "object") return { ok: false, error: "bad_request" };
  const action = String(body.action ?? "");
  if (!Object.hasOwn(ITEM_TYPE, action)) return { ok: false, error: "bad_request" };
  const lineIds = Array.isArray(body.lineIds) ? [...new Set(body.lineIds.filter((x) => typeof x === "string" && x))].slice(0, 200) : [];
  const statusId = Number(body.statusId);
  if (lineIds.length === 0 || !Number.isInteger(statusId) || statusId <= 0) return { ok: false, error: "bad_request" };
  const sbts = action === "SBTS";
  return {
    ok: true,
    value: {
      action, itemType: ITEM_TYPE[action], lineIds, statusId,
      remarks: clean(body.remarks, 2000),
      // SBTS rows have no warehouse code in the old system; the others use the one typed, else the order number.
      warehouseCode: sbts ? "" : clean(body.warehouseCode, 60),
      rma: sbts ? clean(body.rma, 100) : "",
      creditFoc: sbts ? clean(body.creditFoc, 40) : "",
    },
  };
}

/** The history text the old Free Stock receive wrote: "ORDER-QTY <time> UTC by <who> — remarks". */
export const receiveNote = ({ lineId, orderName, qty, at, operator, remarks }) =>
  `[stock-source-detail:${String(lineId ?? "").split("/").pop()}] ${orderName}-${qty} ${at.toISOString().slice(0, 19).replace("T", " ")} UTC by ${operator}${remarks ? ` — ${remarks}` : ""}`;
