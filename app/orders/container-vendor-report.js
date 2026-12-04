// Container by Vendor: the old styledStockReport_XLSXWriter.php export. One sheet per vendor, one row per SKU and product code,
// stock split by arrival date, orders taken in the chosen period split by order prefix.

/** The vendors the old report covered (sheets only for these, in this order). */
export const REPORT_VENDORS = [
  "Anji Gaosen", "B Chair Ceramic", "Cheng Cheng", "Foshan Jirun", "Haoxin New", "Hope Beds", "Lejiang", "Shenzhen Mebon",
  "Sidixuan Steel", "Sofa House", "Taishan YG", "Taitian Marble", "Tianhui Furniture", "Y ME", "Yongsheng Swivel Chair", "Yaliang Steel",
];

export const PRESETS = [
  { value: "this_week", label: "This Week" }, { value: "this_month", label: "This Month" },
  { value: "last_month", label: "Last Month" }, { value: "last_2_months", label: "Last 2 Months" },
  { value: "last_6_months", label: "Last 6 Months" }, { value: "this_year", label: "This Year" },
  { value: "last_year", label: "Last Year" }, { value: "custom", label: "Custom Range" },
];

const iso = (d) => d.toISOString().slice(0, 10);
const utc = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)); };
export const isValidDate = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && iso(utc(s)) === s;
export const addDays = (s, n) => { const d = utc(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
export const todayLondon = (now = new Date()) => now.toLocaleDateString("en-CA", { timeZone: "Europe/London" });

/** [start, end] for a preset as of `today` (YYYY-MM-DD), the same rules as the old page; null for custom or unknown presets. */
export function resolvePreset(preset, today) {
  const t = utc(today);
  const first = (y, m) => new Date(Date.UTC(y, m, 1));
  const last = (y, m) => new Date(Date.UTC(y, m + 1, 0));
  const y = t.getUTCFullYear(), m = t.getUTCMonth();
  switch (preset) {
    case "this_week": { const back = (t.getUTCDay() + 6) % 7; return [addDays(today, -back), today]; }
    case "this_month": return [iso(first(y, m)), today];
    case "last_month": return [iso(first(y, m - 1)), iso(last(y, m - 1))];
    case "last_2_months": return [iso(first(y, m - 2)), today];
    case "last_6_months": { const d = utc(today); d.setUTCMonth(d.getUTCMonth() - 6); return [iso(d), today]; }
    case "this_year": return [`${y}-01-01`, today];
    case "last_year": return [`${y - 1}-01-01`, `${y - 1}-12-31`];
    default: return null;
  }
}

/** { start, end, preset } from the request, or null when the range is not valid. */
export function parseRange({ preset, start, end }, today) {
  let s = start ?? "", e = end ?? "";
  const known = PRESETS.some((p) => p.value === preset);
  if (known && preset !== "custom") { const r = resolvePreset(preset, today); if (r) [s, e] = r; }
  if (!isValidDate(s) || !isValidDate(e) || s > e) return null;
  return { start: s, end: e, preset: known ? preset : "" };
}

export const reportFilename = ({ preset, start, end }, time = "") => {
  const label = PRESETS.find((p) => p.value === preset && p.value !== "custom")?.label.replace(/ /g, "");
  return `Container_By_Vendor_${label ? `${label}_` : ""}${start}_to_${end}${time ? `_${time}` : ""}.xlsx`;
};

const orderKind = (name) => {
  const n = String(name ?? "").replace(/^#/, "").trim().toUpperCase();
  if (n.startsWith("R")) return null; // replacement orders
  if (n.startsWith("HMZ")) return "humz";
  if (n.startsWith("CFS") || n.startsWith("TFS")) return "normal";
  if (n.startsWith("UD")) return "ud";
  if (n.startsWith("CSH")) return "shop";
  return null;
};

/**
 * stocks: [{ itemVendor, sku, productCode, productName, warehouseCode, qty, addedQty, totalCbm, expectedDate: 'YYYY-MM-DD'|null }]
 * allocations: [{ productCode, orderName, qty, day: 'YYYY-MM-DD' }]
 * Returns { vendor: rows[] } in the old vendor order; rows are sorted by SKU.
 */
export function vendorRows({ stocks, allocations, start, end, today }) {
  const sales = new Map();
  for (const a of allocations) {
    if (!(a.qty > 0) || a.day < start || a.day > end) continue;
    const kind = orderKind(a.orderName);
    if (!kind) continue;
    const s = sales.get(a.productCode) ?? { humz: 0, normal: 0, ud: 0, shop: 0 };
    s[kind] += a.qty;
    sales.set(a.productCode, s);
  }
  const waterEnd = addDays(today, 42);
  const groups = new Map();
  for (const st of stocks) {
    if (!st.sku || !st.productCode || !REPORT_VENDORS.includes(st.itemVendor)) continue;
    const key = `${st.itemVendor}\u0000${st.sku}\u0000${st.productCode}`;
    const g = groups.get(key) ?? { vendor: st.itemVendor, sku: st.sku, code: st.productCode, name: "", whs: "", inStock: 0, onWater: 0, inProd: 0, cbmTotal: 0, added: 0 };
    if (st.productName > g.name) g.name = st.productName; // MAX(), as the old query
    if ((st.warehouseCode ?? "") > g.whs) g.whs = st.warehouseCode ?? "";
    const d = st.expectedDate;
    if (d) {
      if (d <= today) g.inStock += st.qty;
      else if (d <= waterEnd) g.onWater += st.qty;
      else g.inProd += st.qty;
    }
    g.cbmTotal += st.totalCbm ?? 0;
    g.added += st.addedQty ?? 0;
    groups.set(key, g);
  }
  const out = Object.fromEntries(REPORT_VENDORS.map((v) => [v, []]));
  for (const g of groups.values()) {
    const s = sales.get(g.code) ?? { humz: 0, normal: 0, ud: 0, shop: 0 };
    const totalSales = s.humz + s.normal + s.ud + s.shop;
    const totalStock = g.inStock + g.onWater + g.inProd;
    const cbm = g.added > 0 ? Math.round((g.cbmTotal / g.added) * 100) / 100 : 0;
    out[g.vendor].push({
      sku: g.sku, name: g.name, code: g.code, whs: g.whs, inStock: g.inStock, onWater: g.onWater, inProd: g.inProd,
      humz: s.humz, normal: s.normal, ud: s.ud, shop: s.shop, totalSales, totalStock,
      ratio: totalSales > 0 ? (totalStock / totalSales).toFixed(2) : "--", cbm, newOrder: 0, totalCbm: 0,
    });
  }
  for (const v of REPORT_VENDORS) out[v].sort((a, b) => (a.sku < b.sku ? -1 : a.sku > b.sku ? 1 : 0));
  return out;
}

const HEAD = ["SKU", "Product Name", "Code", "WHS Code", "In Stock", "On Water", "In Production", "HUMZ Orders", "Normal Orders", "UD Orders", "Shop Orders", "Total Sales", "Total Stock", "Ratio", "CBM", "New Order", "Total CBM"];
const WIDTHS = [14, 42, 18, 15, 10, 10, 14, 12, 12, 12, 12, 12, 12, 10, 8, 10, 10];
const BAND = (i) => (i <= 3 ? "F2F2F2" : i <= 6 ? "DAE8FC" : i <= 10 ? "FFE6CC" : i <= 12 ? "E2EFDA" : "FCE4D6");

/** The sheets for buildXlsx: a sheet only for vendors that have rows, coloured in the old column bands. */
export function vendorSheets(byVendor) {
  const sheets = [];
  for (const vendor of REPORT_VENDORS) {
    const rows = byVendor[vendor] ?? [];
    if (rows.length === 0) continue;
    const head = HEAD.map((h) => ({ v: h, style: { bold: true, fill: "D9D9D9", halign: "center", border: true } }));
    const body = rows.map((r) => [r.sku, r.name, r.code, r.whs, r.inStock, r.onWater, r.inProd, r.humz, r.normal, r.ud, r.shop, r.totalSales, r.totalStock, r.ratio, r.cbm, r.newOrder, r.totalCbm].map((v, i) => ({
      v,
      style: { fill: BAND(i), border: true, halign: i === 1 ? "left" : i <= 3 ? "center" : "right", numFmt: i >= 4 && i <= 12 ? "0" : i === 13 || i === 14 || i === 16 ? "0.00" : i === 15 ? "0" : undefined },
    })));
    sheets.push({ name: vendor, widths: WIDTHS, freezeRows: 1, rows: [head, ...body] });
  }
  return sheets.length ? sheets : [{ name: "Container by Vendor", widths: WIDTHS, freezeRows: 1, rows: [HEAD.map((h) => ({ v: h, style: { bold: true, fill: "D9D9D9", halign: "center", border: true } }))] }];
}
