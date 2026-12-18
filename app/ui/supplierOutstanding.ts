// Supplier Outstanding Summary (old Downloads menu). Every call returns { ok: false, message } instead of throwing.
import { callBackendResult } from './backend';

export type OutView = 'data' | 'reports';
export interface OutQuery { from: string; to: string; view: OutView; status: number | null; brand: string }
export interface OutRow {
  lineId: string; orderId: string; orderName: string; orderDate: string; brand: string; terms: string; title: string; variantTitle: string; code: string; quantity: number;
  finalMinor: number | null; statusId: number; status: string; expectedDate: string; deliveryDate: string;
}
export interface OutReport {
  from: string; to: string; view: OutView; rows: OutRow[]; byStatus: { statusId: number; status: string; amountMinor: number }[]; byBrand: { brand: string; amountMinor: number }[];
  totalMinor: number; count: number; brands: string[]; costLookup: string; capped: boolean;
}
type Result<T> = { ok: true; data: T } | { ok: false; message: string };

export async function loadOutstanding(q: OutQuery, fetchFn: typeof fetch = fetch): Promise<Result<OutReport>> {
  try {
    const s = new URLSearchParams({ from: q.from, to: q.to, view: q.view });
    if (q.status) s.set('status', String(q.status));
    if (q.brand) s.set('brand', q.brand);
    const res = await callBackendResult(`/api/supplier-outstanding?${s}`, undefined, fetchFn);
    const b = res.body as (OutReport & { message?: string }) | null;
    return res.ok && Array.isArray(b?.rows) ? { ok: true, data: b } : { ok: false, message: b?.message ?? `The server answered with status ${res.status}.` };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : String(e) };
  }
}

const cell = (v: string) => (/^[=+@\t\r]/.test(v) || /^-(?![\d.]+$)/.test(v) ? `'${v}` : v);
const line = (cells: string[]) => cells.map((c) => `"${cell(c).replace(/"/g, '""')}"`).join(',');
const pounds = (m: number | null) => (m == null ? '' : (m / 100).toFixed(2));
const dmy = (iso: string) => (iso ? iso.split('T')[0].split('-').reverse().join('/') : '');

/** The table on show, as the old Export To CSV. */
export function outstandingCsv(d: OutReport): string {
  const out: string[][] = [];
  if (d.view === 'data') {
    out.push(['Order Date', 'Order No', 'Brand', 'Type', 'Product', 'Qty', 'Total Cost', 'Item Status', 'Expected Date', 'Delivery Date']);
    for (const r of d.rows) out.push([dmy(r.orderDate), r.orderName, r.brand, r.terms, `${r.title}${r.variantTitle ? ` - ${r.variantTitle}` : ''}`, String(r.quantity), pounds(r.finalMinor), r.status, dmy(r.expectedDate), dmy(r.deliveryDate)]);
  } else {
    out.push(['Status Wise Report'], ['Status', 'Amount']);
    for (const s of d.byStatus) out.push([s.status, pounds(s.amountMinor)]);
    out.push([''], ['Brand Wise Report'], ['Brand', 'Amount']);
    for (const b of d.byBrand) out.push([b.brand, pounds(b.amountMinor)]);
  }
  return `\uFEFF${out.map(line).join('\r\n')}\r\n`;
}
export { dmy };
