// Container Stock Report (legacy PLA/containerStockReport.php, Downloads menu): for each container product (by factory and code) the
// landed cost and selling price, what is in stock (expected date today or earlier), what is still on the water (a later date) and what was
// sold in the dates chosen (allocated to orders), with the cost and selling value of each. "Reports" totals the same per factory.
// Read only: the old page could also change selling prices (discount / markup) and discontinue products; prices live in Shopify now.
export const VIEWS = ["data", "reports"];
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const validDate = (d) => typeof d === "string" && DATE.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`));
const ukDay = (offset = 0) => new Date(Date.now() + offset * 86400000).toLocaleDateString("en-CA", { timeZone: "Europe/London" });

/** Reads ?from=&to=&view=&factory=. The old page's default is the last 30 days. */
export function parseStockReportParams(search, today = ukDay()) {
  const back = (d) => new Date(Date.parse(`${d}T00:00:00Z`) - 30 * 86400000).toISOString().slice(0, 10);
  let from = validDate(search.get("from")) ? search.get("from") : back(today);
  let to = validDate(search.get("to")) ? search.get("to") : today;
  if (from > to) [from, to] = [to, from];
  return { from, to, view: VIEWS.includes(search.get("view")) ? search.get("view") : "data", factory: (search.get("factory") ?? "").trim().slice(0, 120), today };
}

const keyOf = (s) => `${s.itemVendor}|${s.productCode}`;

/**
 * stocks: ContainerStock rows (expectedDate as YYYY-MM-DD or null). sold: [{ itemVendor, productCode, qty }] allocated in the dates.
 * Returns { rows, factories, totals } with money in minor units; rows are sorted by factory then code.
 */
export function buildStockReport(stocks, sold, p) {
  const by = new Map();
  for (const s of stocks) {
    const row = by.get(keyOf(s)) ?? { factory: s.itemVendor, code: s.productCode, sku: s.sku ?? "", name: s.productName, warehouse: s.warehouseCode ?? "", cbm: s.totalCbm ?? null, costMinor: s.costMinor ?? null, priceMinor: s.priceMinor ?? null, inStock: 0, onWater: 0, sold: 0, newest: "" };
    const when = s.expectedDate ?? "";
    if (when >= row.newest) { row.newest = when; row.costMinor = s.costMinor ?? row.costMinor; row.priceMinor = s.priceMinor ?? row.priceMinor; row.name = s.productName || row.name; row.cbm = s.totalCbm ?? row.cbm; row.warehouse = s.warehouseCode ?? row.warehouse; }
    if (s.qty > 0) {
      if (s.expectedDate && s.expectedDate > p.today) row.onWater += s.qty;
      else row.inStock += s.qty;
    }
    by.set(keyOf(s), row);
  }
  for (const x of sold) {
    const row = by.get(keyOf(x));
    if (row) row.sold += x.qty;
  }
  const rows = [...by.values()]
    .filter((r) => !p.factory || r.factory === p.factory)
    .map(({ newest, ...r }) => ({ ...r, totalCostMinor: (r.costMinor ?? 0) * (r.inStock + r.onWater), totalSellingMinor: (r.priceMinor ?? 0) * (r.inStock + r.onWater), soldMinor: (r.priceMinor ?? 0) * r.sold }))
    .sort((a, b) => a.factory.localeCompare(b.factory) || a.code.localeCompare(b.code));
  const sum = (list, f) => list.reduce((s, r) => s + f(r), 0);
  const factories = [...new Set(rows.map((r) => r.factory))].map((factory) => {
    const mine = rows.filter((r) => r.factory === factory);
    return { factory, products: mine.length, inStock: sum(mine, (r) => r.inStock), onWater: sum(mine, (r) => r.onWater), sold: sum(mine, (r) => r.sold), totalCostMinor: sum(mine, (r) => r.totalCostMinor), totalSellingMinor: sum(mine, (r) => r.totalSellingMinor), soldMinor: sum(mine, (r) => r.soldMinor) };
  });
  const totals = { products: rows.length, inStock: sum(rows, (r) => r.inStock), onWater: sum(rows, (r) => r.onWater), sold: sum(rows, (r) => r.sold), totalCostMinor: sum(rows, (r) => r.totalCostMinor), totalSellingMinor: sum(rows, (r) => r.totalSellingMinor), soldMinor: sum(rows, (r) => r.soldMinor) };
  return { rows: p.view === "data" ? rows : [], factories: p.view === "reports" ? factories : [], totals };
}

export async function containerStockReport(db, shop, p) {
  const stocks = await db.containerStock.findMany({
    where: { shop },
    select: { itemVendor: true, sku: true, productCode: true, productName: true, warehouseCode: true, qty: true, totalCbm: true, costMinor: true, priceMinor: true, expectedDate: true },
  });
  const allocs = await db.containerAllocation.findMany({
    where: { shop, qty: { gt: 0 }, createdAt: { gte: new Date(`${p.from}T00:00:00.000Z`), lte: new Date(`${p.to}T23:59:59.999Z`) } },
    select: { qty: true, containerStock: { select: { itemVendor: true, productCode: true } } },
  });
  const all = stocks.map((s) => ({ ...s, expectedDate: s.expectedDate ? s.expectedDate.toISOString().slice(0, 10) : null }));
  const sold = allocs.filter((a) => a.containerStock).map((a) => ({ itemVendor: a.containerStock.itemVendor, productCode: a.containerStock.productCode, qty: a.qty }));
  return { from: p.from, to: p.to, view: p.view, factory: p.factory, factoryChoices: [...new Set(stocks.map((s) => s.itemVendor))].sort((a, b) => a.localeCompare(b)), ...buildStockReport(all, sold, p) };
}
