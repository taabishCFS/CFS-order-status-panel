// Pure rules for the Orders by Brand CSV exports (legacy Export 2 and Export 3). No database or Shopify access.
export const EXPORT_HEADERS = {
  1: ["Order Date", "Order Number", "Brand Name", "Range Name", "Product Id", "Product Name", "Product Code", "Size", "Size Options", "Size Cost Price", "Size Sale Price", "Total Size Cost", "Total Size Sale", "Color", "Color Options", "Color Cost Price", "Color Sale Price", "Total Color Cost", "Total Color Sale", "Accessories Name", "Accessories Cost Price", "Accessories Sale Price", "Total Accessories Cost", "Total Accessories Sale", "Product Main Cost", "Product Main Sale", "Product Main Total Cost", "Product Main Total Sale", "TOTAL COST PRICE(VAR COST + COLOR COST + ACCESS COST)", "fPrice", "Qty", "fTotalPrice", "Order Status"],
  2: ["iOrderDetailId", "Order Date", "Order Number", "Product Name", "Product Code", "Size Options", "Color", "Qty", "Order Status", "Expected Date", "New Expected Date", "SO No."],
  3: ["Order Date", "Order Number", "Brand Name", "Range Name", "Product Name", "Product Code", "Size Options", "Product Cost", "Variant & Access COST", "Unit Sale", "Qty", "Total Sale", "Final Sale Price", "PO Number", "Order Status", "Expected Date"],
};

/** One CSV cell. Text that a spreadsheet would run as a formula gets a leading apostrophe. */
export function csvCell(value) {
  if (value === null || value === undefined) return "";
  let text = String(value);
  if (typeof value === "string" && (/^[=+@\t\r]/.test(text) || /^-(?![\d.]+$|-+$)/.test(text))) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export const buildCsv = (headers, rows) => [headers, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";

const ukDate = (d) => new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", day: "2-digit", month: "2-digit", year: "numeric" }).format(d);
const dmy = (iso) => (iso ? iso.split("-").reverse().join("/") : "---");
const pounds = (minor) => (minor / 100).toFixed(2);

/**
 * One export row. `line` is a stored OrderLine; ctx is { orderName, statusLabel, cost }, where
 * cost is null or { costMinor: number | null, range: string } looked up in Shopify.
 */
export function exportRow(kind, line, ctx) {
  const date = ukDate(line.orderCreatedAt);
  const size = line.variantTitle || "---";
  if (kind === 1) return detailRow(date, line, ctx);
  if (kind === 2) {
    return [line.lineId.split("/").pop(), date, ctx.orderName, line.title, line.sku ?? "", size, "---", line.quantity, ctx.statusLabel ?? "", dmy(line.expectedDate), "", ""];
  }
  const cost = ctx.cost?.costMinor;
  const finalUnit = Math.round((line.priceMinor * line.quantity - line.discountMinor) / line.quantity);
  return [
    date, ctx.orderName, line.vendor?.trim() || "Unmapped", ctx.cost?.range ?? "", line.title, line.sku ?? "", line.variantTitle ?? "",
    cost == null ? "" : String(cost / 100), cost == null ? "" : pounds(cost),
    pounds(line.priceMinor), line.quantity, pounds(line.priceMinor * line.quantity), pounds(finalUnit),
    "", ctx.statusLabel ?? "", dmy(line.expectedDate),
  ];
}

/**
 * The old first Export: cost and sale of the product and its size. A Shopify variant is the old "size"; colours and accessories
 * are part of the variant here, so those columns stay empty. "Main Sale" is the price before reduction (compare-at), else the sold price.
 */
function detailRow(date, line, ctx) {
  const { costMinor = null, compareAtMinor = null, range = "" } = ctx.cost ?? {};
  const qty = line.quantity;
  const num = (minor) => (minor == null ? "" : String(minor / 100));
  const times = (minor) => (minor == null ? "" : num(minor * qty));
  const two = (minor) => (minor == null ? "" : pounds(minor));
  const option = line.variantTitle && line.variantTitle !== "Default Title" ? line.variantTitle : "";
  const main = compareAtMinor ?? line.priceMinor;
  return [
    date, ctx.orderName, line.vendor?.trim() || "Unmapped", range, line.productId?.split("/").pop() ?? "", line.title, line.sku ?? "",
    option ? "Size::" : "", option ? `${option}=${num(costMinor)}=${num(line.priceMinor)}::` : "",
    option ? num(costMinor) : "", option ? num(line.priceMinor) : "", option ? times(costMinor) : 0, option ? times(line.priceMinor) : 0,
    "", "", "", "", 0, 0, "", "", "", 0, 0,
    num(costMinor), num(main), times(costMinor), times(main),
    two(costMinor == null ? null : costMinor * qty), pounds(line.priceMinor), qty, pounds(line.priceMinor * qty), ctx.statusLabel ?? "",
  ];
}

const slug = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** e.g. orders-export-3-actona-2026-11-20.csv */
export const exportFilename = (kind, brand, today = new Date()) => kind === 1 ? "order_export.csv" : `orders-export-${kind}${brand ? `-${slug(brand)}` : ""}-${today.toISOString().slice(0, 10)}.csv`;
