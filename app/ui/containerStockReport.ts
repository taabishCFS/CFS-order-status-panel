// Container Stock Report (old Downloads menu). Every call returns { ok: false, message } instead of throwing.
import { callBackendResult } from './backend';

export type StockView = 'data' | 'reports';
export interface StockQuery { from: string; to: string; view: StockView; factory: string }
export interface StockRow {
  factory: string; code: string; sku: string; name: string; warehouse: string; cbm: number | null; costMinor: number | null; priceMinor: number | null;
  inStock: number; onWater: number; sold: number; totalCostMinor: number; totalSellingMinor: number; soldMinor: number;
}
export interface FactoryRow { factory: string; products: number; inStock: number; onWater: number; sold: number; totalCostMinor: number; totalSellingMinor: number; soldMinor: number }
export interface StockReport {
  from: string; to: string; view: StockView; factory: string; factoryChoices: string[]; rows: StockRow[]; factories: FactoryRow[];
  totals: { products: number; inStock: number; onWater: number; sold: number; totalCostMinor: number; totalSellingMinor: number; soldMinor: number };
}
type Result<T> = { ok: true; data: T } | { ok: false; message: string };

export async function loadStockReport(q: StockQuery, fetchFn: typeof fetch = fetch): Promise<Result<StockReport>> {
  try {
    const s = new URLSearchParams({ from: q.from, to: q.to, view: q.view });
    if (q.factory) s.set('factory', q.factory);
    const res = await callBackendResult(`/api/container-stock-report?${s}`, undefined, fetchFn);
    const b = res.body as (StockReport & { message?: string }) | null;
    return res.ok && b?.totals ? { ok: true, data: b } : { ok: false, message: b?.message ?? `The server answered with status ${res.status}.` };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : String(e) };
  }
}

const cell = (v: string) => (/^[=+@\t\r]/.test(v) || /^-(?![\d.]+$)/.test(v) ? `'${v}` : v);
const line = (cells: string[]) => cells.map((c) => `"${cell(c).replace(/"/g, '""')}"`).join(',');
const pounds = (m: number | null) => (m == null ? '' : (m / 100).toFixed(2));

/** The table on show, as the old Export To CSV. */
export function stockCsv(d: StockReport): string {
  const out: string[][] = [];
  if (d.view === 'data') {
    out.push(['Products', 'SKU', 'Factory', 'Code', 'WHS', 'CBM / Product', 'Landed Cost', 'Selling Price', 'QTY Instock', 'QTY On Water', 'QTY Sold', 'Total Cost', 'Total Selling', 'Total Sold Price']);
    for (const r of d.rows) out.push([r.name, r.sku, r.factory, r.code, r.warehouse, r.cbm == null ? '' : String(r.cbm), pounds(r.costMinor), pounds(r.priceMinor), String(r.inStock), String(r.onWater), String(r.sold), pounds(r.totalCostMinor), pounds(r.totalSellingMinor), pounds(r.soldMinor)]);
  } else {
    out.push(['Factory', 'Products', 'QTY Instock', 'QTY On Water', 'QTY Sold', 'Total Cost', 'Total Selling', 'Total Sold Price']);
    for (const f of d.factories) out.push([f.factory, String(f.products), String(f.inStock), String(f.onWater), String(f.sold), pounds(f.totalCostMinor), pounds(f.totalSellingMinor), pounds(f.soldMinor)]);
  }
  return `\uFEFF${out.map(line).join('\r\n')}\r\n`;
}
