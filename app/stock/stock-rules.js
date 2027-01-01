// Stock list rules, ported from the old desktop stock tool (stock_logic.py, stock_matcher.py, variant_processor.py, date_normaliser.py).
// Pure: no database, no Shopify. A supplier row is { code, onHand, nextDate, status } (the old tool's standard file: Product code, on hand,
// Next Available Date, inOutStock). An item is one Shopify variant: { variantId, productId, title, productTitle, sku, option, codes: { variantCode, productCode, sku }, ... }.

export const IN = "IN STOCK";
export const OUT = "OUT OF STOCK";
// Supplier wording that still means there is stock.
const IN_WORDS = new Set(["IN STOCK", "LOW STOCK", "LIMITED STOCK"]);
export const NO_DATE = "NA";
const MAX_FUTURE_DAYS = 365;
export const ORDER_AHEAD_QTY = 5; // an order-ahead variant is shown with this quantity (the variant-sync-tool's rule)
const DAY = 86400000;

/** Codes are compared without hyphens, spaces and case ("PRV-TB5/HD310" = "PRVTB5/HD310" = "prv tb5 / hd310"). "/" is kept: it joins the parts of a set. */
export const normalizeCode = (v) => String(v ?? "").trim().toUpperCase().replace(/[-\s]+/g, "");

const MONTHS = { january: 1, jan: 1, february: 2, feb: 2, march: 3, mar: 3, april: 4, apr: 4, may: 5, june: 6, jun: 6, july: 7, jul: 7, august: 8, aug: 8, september: 9, sep: 9, sept: 9, october: 10, oct: 10, november: 11, nov: 11, december: 12, dec: 12 };
const MONTH_WORDS = Object.keys(MONTHS).sort((a, b) => b.length - a.length).join("|");
const pad = (n) => String(n).padStart(2, "0");
const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const valid = (y, m, d) => { const t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d; };
const iso = (y, m, d) => (valid(y, m, d) ? `${y}-${pad(m)}-${pad(d)}` : "");
const fullYear = (y) => (y < 100 ? 2000 + y : y);

/** Any date a supplier may write ("2026-12-22", "22/12/26", "Mid March", "July 2026", "ETA 04/07/2026 (subject to change)") as YYYY-MM-DD, or "" if it is not one. */
export function normaliseDate(value, today = new Date()) {
  const text = String(value ?? "").trim();
  if (!text || ["NA", "N/A", "NONE", "NAN", "-"].includes(text.toUpperCase())) return "";
  const low = text.toLowerCase();
  const year = today.getUTCFullYear();
  const guessYear = (m) => (m < today.getUTCMonth() + 1 ? year + 1 : year);
  // Early / Mid / End / Start of a month: 10th, 20th, last day, 1st
  const part = new RegExp(`(early|mid|end|start|beginning)\\s+(?:of\\s+)?(${MONTH_WORDS})(?:\\s+(\\d{4}))?$`).exec(low);
  if (part) {
    const m = MONTHS[part[2]];
    const y = part[3] ? Number(part[3]) : guessYear(m);
    const d = { early: 10, mid: 20, start: 1, beginning: 1 }[part[1]] ?? lastDay(y, m);
    return iso(y, m, d);
  }
  const monthYear = new RegExp(`^(${MONTH_WORDS})\\s+(\\d{4})$`).exec(low);
  if (monthYear) return iso(Number(monthYear[2]), MONTHS[monthYear[1]], 1);
  const clean = text.replace(/\s+\d{2}:\d{2}(:\d{2})?(\.\d+)?$/, "").replace(/T\d{2}:\d{2}.*$/, "").trim();
  let m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(clean);
  if (m) return iso(Number(m[1]), Number(m[2]), Number(m[3]));
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/.exec(clean);
  if (m) return iso(fullYear(Number(m[3])), Number(m[2]), Number(m[1]));
  m = new RegExp(`^(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${MONTH_WORDS})\\.?,?\\s+(\\d{4})$`).exec(low);
  if (m) return iso(Number(m[3]), MONTHS[m[2]], Number(m[1]));
  m = new RegExp(`^(${MONTH_WORDS})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})$`).exec(low);
  if (m) return iso(Number(m[3]), MONTHS[m[1]], Number(m[2]));
  // a date buried in a longer sentence
  m = /(?<!\d)(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})(?!\d)/.exec(clean);
  if (m) { const out = iso(fullYear(Number(m[3])), Number(m[2]), Number(m[1])); if (out) return out; }
  m = new RegExp(`(?<!\\d)(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${MONTH_WORDS})\\s+(\\d{4})(?!\\d)`).exec(low);
  if (m) { const out = iso(Number(m[3]), MONTHS[m[2]], Number(m[1])); if (out) return out; }
  return "";
}

const todayIso = (today) => today.toISOString().slice(0, 10);
const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY);
/** A confirmed date before today (a blank or unreadable value is never "past"). */
export const isPast = (value, today = new Date()) => { const d = normaliseDate(value, today); return Boolean(d) && d < todayIso(today); };
export const isTooFar = (value, today = new Date()) => { const d = normaliseDate(value, today); return Boolean(d) && daysBetween(todayIso(today), d) > MAX_FUTURE_DAYS; };
/** The latest of several dates (YYYY-MM-DD), or "". */
export const latestDate = (values, today = new Date()) => values.map((v) => normaliseDate(v, today)).filter(Boolean).sort().pop() ?? "";

/** A lead time is kept as written, unless it is blank or a leftover image address. */
export const cleanDeliveryTime = (v) => { const t = String(v ?? "").trim(); return !t || /http/i.test(t) || t.startsWith("://") ? "" : t; };

const numeric = (v) => { const t = String(v ?? "").trim().replace(/,/g, ""); if (t === "") return null; const n = Number(t); return Number.isFinite(n) ? n : null; };

/**
 * One supplier row into { usable, qty, status, date }.
 * A number on hand decides quantity and status (negatives become 0). Without one, the supplier's own IN STOCK / OUT OF STOCK text is used (LOW STOCK and LIMITED STOCK count as in stock)
 * (quantity stays unknown). Any other text ("PRE ORDER", "COMING SOON") counts as out of stock. With neither, the row is not usable.
 * A restock date that has passed cannot be trusted on a row that is not in stock: it is forced out of stock.
 */
export function resolveStock(row, today = new Date()) {
  const n = numeric(row?.onHand);
  const hasQty = n !== null;
  let raw = String(row?.status ?? "").trim().toUpperCase().replace(/\s+/g, " ");
  if (IN_WORDS.has(raw)) raw = IN;
  const known = raw === IN || raw === OUT;
  const other = !known && raw !== "";
  let qty = hasQty ? Math.max(0, Math.trunc(n)) : null;
  let status = hasQty ? (qty > 0 ? IN : OUT) : known ? raw : other ? OUT : "";
  let usable = hasQty || known || other;
  if (isPast(row?.nextDate, today) && status !== IN) {
    status = OUT;
    if (hasQty) qty = 0;
    usable = true;
  }
  return { usable, qty, status, date: row?.nextDate ?? "" };
}

const isSetCode = (code) => String(code).includes("/");
const setParts = (code) => String(code).split("/").map((p) => p.trim()).filter(Boolean);

/**
 * A map of normalised code -> supplier row, plus one made-up row for each set code (for example "RUSEXT/RUSCH") whose parts are all in the
 * supplier list: quantity = the lowest of the parts (blank if any is unknown); in stock only when every part is; date = the latest date of
 * the parts that are not in stock. A set with a part the supplier does not list is left out (it shows as not matched).
 */
export function buildSupplierMap(rows, wantedCodes = [], today = new Date()) {
  const map = new Map();
  for (const r of rows) { const k = normalizeCode(r.code); if (k && !map.has(k)) map.set(k, r); }
  for (const code of new Set(wantedCodes)) {
    if (!isSetCode(code) || map.has(code)) continue;
    const parts = setParts(code).map((p) => map.get(p.toUpperCase()));
    if (parts.length < 2 || parts.some((p) => !p)) continue;
    const res = parts.map((p) => resolveStock(p, today));
    const allIn = res.every((r) => r.usable && r.status === IN);
    const qtys = res.map((r) => r.qty);
    map.set(code, {
      code,
      onHand: qtys.every((q) => q !== null) ? String(Math.min(...qtys)) : "",
      nextDate: latestDate(res.filter((r) => r.status !== IN).map((r) => r.date), today),
      status: allIn ? IN : OUT,
    });
  }
  return map;
}

const SET_SIZE = /(\d+)\s*x?\s*(?:chairs?|stools?)/i;
/** "2 Chairs", "12 Stools" -> 2, 12; anything else 1. The supplier counts single units, the option says how many come in the set. */
export const setSize = (option) => { const m = SET_SIZE.exec(String(option ?? "")); const n = m ? Number(m[1]) : 1; return n > 0 ? n : 1; };
/** A title that starts with a multiplier ("2 x Oak Chair"). */
export const soldInMultiples = (title) => /^\s*\d+\s*[xX]\b/.test(String(title ?? ""));

const CODE_KEYS = ["variantCode", "productCode", "sku"];
/** Which of the item's codes lines up with this supplier list: the one that overlaps most (the variant code wins a tie). */
export function detectMatchKey(items, supplierRows) {
  const wanted = new Set(supplierRows.map((r) => normalizeCode(r.code)).filter(Boolean));
  let best = "variantCode";
  let bestN = -1;
  for (const key of CODE_KEYS) {
    const n = new Set(items.map((i) => normalizeCode(i.codes?.[key])).filter((c) => c && wanted.has(c))).size;
    if (n > bestN) { best = key; bestN = n; }
  }
  return best;
}

const sameQty = (a, b) => (a ?? null) === (b ?? null);

/**
 * What the stock list does to each item.
 * items: Shopify variants. rows: supplier rows. Options: { leadTime, today, matchKey }.
 * Returns { matchKey, changes, unchanged, skipped, notInList, notInShopify, products, counts }.
 *  - changes / unchanged: matched variants with { item, qty, status, dueDate, delivery, before, write: { qty, status, dueDate, delivery } } (write = only what differs)
 *  - skipped: always empty now (kept so callers need not change)
 *  - notInList: variants the supplier list does not have (the "missing" products)
 *  - notInShopify: supplier rows no variant matches (the "extra" products)
 *  - products: product-level status, for a product whose variants were all matched
 */
export function planStock(items, rows, { leadTime = "", today = new Date(), matchKey } = {}) {
  const key = matchKey ?? detectMatchKey(items, rows);
  const codeOf = (i) => normalizeCode(i.codes?.[key]);
  const map = buildSupplierMap(rows, items.map(codeOf), today);
  const lead = cleanDeliveryTime(leadTime);
  const changes = [];
  const unchanged = [];
  const skipped = [];
  const notInList = [];
  const used = new Set();
  const tod = todayIso(today);
  for (const item of items) {
    const code = codeOf(item);
    const row = code ? map.get(code) : undefined;
    if (!row) { notInList.push(item); continue; }
    used.add(code);
    const res = resolveStock(row, today);
    if (!res.usable) { notInList.push({ ...item, reason: "The supplier row has no quantity or status." }); continue; }
    let { qty, status } = res;
    const baseStatus = status; // the product's own status, before it is split into sets
    if (qty !== null) {
      const size = setSize(item.option);
      if (size > 1) { qty = Math.floor(qty / size); status = qty > 0 ? IN : OUT; }
    }
    if (soldInMultiples(item.productTitle) && numeric(row.onHand) === 1) { qty = 0; status = OUT; }
    const date = normaliseDate(res.date, today);
    const dueDate = status === OUT && baseStatus === OUT && date && date >= tod && !isTooFar(date, today) ? date : NO_DATE;
    const delivery = status === IN && lead ? lead : null;
    const before = item.current ?? {};
    const write = {};
    // Order-ahead (set by the variant-sync-tool): an out-of-stock variant due before its cut-off is shown as in stock with quantity 5 while it still
    // qualifies; the real status, date and delivery time above are written as usual. Once it no longer qualifies the override is cleared.
    let ahead = null;
    if (item.override) {
      ahead = status === OUT && dueDate !== NO_DATE && dueDate >= tod && Boolean(item.overrideCutoff) && dueDate < item.overrideCutoff;
      if (ahead) qty = ORDER_AHEAD_QTY; else write.clearOverride = true;
    }
    if (qty !== null && !sameQty(qty, before.qty)) write.qty = qty;
    if (status && status !== before.status) write.status = status;
    if (dueDate !== (before.dueDate ?? "")) write.dueDate = dueDate;
    if (delivery && delivery !== (before.delivery ?? "")) write.delivery = delivery;
    const out = { item, qty, status, dueDate, delivery, before, write, ahead };
    (Object.keys(write).length ? changes : unchanged).push(out);
  }
  const notInShopify = rows.filter((r) => { const k = normalizeCode(r.code); return k && !used.has(k) && !isSetCode(k); });
  // product level: only when every variant of the product was matched and not skipped
  const all = [...changes, ...unchanged];
  const byProduct = new Map();
  for (const a of all) { const l = byProduct.get(a.item.productId) ?? []; l.push(a); byProduct.set(a.item.productId, l); }
  // a product's own override is cleared when none of its variants keeps one (a variant the list does not cover is left as it is)
  const clearProducts = [];
  for (const [productId, list] of new Map(items.map((i) => [i.productId, i])).entries()) {
    if (!list.productOverride) continue;
    const kept = all.some((a) => a.item.productId === productId && a.ahead) || notInList.some((i) => i.productId === productId && i.override);
    if (!kept) clearProducts.push(productId);
  }
  const sizeOf = new Map();
  for (const i of items) sizeOf.set(i.productId, (sizeOf.get(i.productId) ?? 0) + 1);
  const products = [];
  for (const [productId, list] of byProduct) {
    if (list.length !== sizeOf.get(productId)) continue;
    const status = list.some((a) => a.status === IN) ? IN : OUT;
    const dates = list.map((a) => a.dueDate).filter((d) => d !== NO_DATE).sort();
    const dueDate = status === OUT && dates.length ? dates[0] : NO_DATE;
    const delivery = status === IN && lead ? lead : null;
    const b = list[0].item.productCurrent ?? {};
    const write = {};
    if (status !== b.status) write.status = status;
    if (dueDate !== (b.dueDate ?? "")) write.dueDate = dueDate;
    if (delivery && delivery !== (b.delivery ?? "")) write.delivery = delivery;
    products.push({ productId, title: list[0].item.productTitle, status, dueDate, delivery, before: b, write });
  }
  const counts = {
    variants: items.length, matched: all.length, changed: changes.length, unchanged: unchanged.length, skipped: skipped.length,
    orderAheadKept: all.filter((a) => a.ahead).length, orderAheadEnded: all.filter((a) => a.write.clearOverride).length,
    notInList: notInList.length, notInShopify: notInShopify.length, listRows: rows.length, productsChanged: products.filter((p) => Object.keys(p.write).length).length,
  };
  return { matchKey: key, changes, unchanged, skipped, notInList, notInShopify, products, clearProducts, counts };
}

/** The supplier list from the standard CSV's rows (objects keyed by the heading). Headings are matched loosely: "Product code", "on hand", "Next Available Date", "inOutStock". */
export function readListRows(records) {
  const clean = (h) => String(h ?? "").trim().toLowerCase().replace(/[^a-z]/g, "");
  const find = (rec, names) => { for (const k of Object.keys(rec)) if (names.includes(clean(k))) return rec[k]; return undefined; };
  const out = [];
  let skipped = 0;
  for (const rec of records) {
    const code = String(find(rec, ["productcode", "code", "sku", "itemnum", "itemnumber"]) ?? "").trim();
    if (!code) { skipped += 1; continue; }
    out.push({
      code,
      onHand: String(find(rec, ["onhand", "qty", "quantity", "stock"]) ?? "").trim(),
      nextDate: String(find(rec, ["nextavailabledate", "nextavailable", "duedate", "date"]) ?? "").trim(),
      status: String(find(rec, ["inoutstock", "status", "stockstatus"]) ?? "").trim(),
    });
  }
  return { rows: out, skipped };
}
