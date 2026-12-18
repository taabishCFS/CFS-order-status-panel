// Refund Transactions report (old Downloads menu, refundReport.php). Every call returns { ok: false, message } instead of throwing.
import { callBackendResult } from './backend';
import { formatMoney } from './orderList';

export type RefundView = 'data' | 'reasons' | 'brands';
export type RefundPay = 'all' | 'paid' | 'unpaid';
export interface RefundQuery { from: string; to: string; view: RefundView; pay: RefundPay; reason: string }
export interface RefundRow {
  id: string; orderId: string; orderName: string; orderDate: string; addedOn: string; payMode: string; amountMinor: number; type: string; reason: string; reasonLabel: string;
  notes: string; refunded: boolean; refundDate: string; operator: string; orderTotalMinor: number; brand: string;
}
export interface ReasonRow { reason: string; label: string; amountMinor: number; count: number }
export interface BrandRow { brand: string; saleMinor: number; refundMinor: number; count: number; percent: number | null }
export interface RefundReport {
  view: RefundView; from: string; to: string; pay: RefundPay; reason: string; capped: boolean;
  rows?: RefundRow[]; reasons?: ReasonRow[]; brands?: BrandRow[];
  totals: { amountMinor?: number; refundMinor?: number; saleMinor?: number; count: number };
  reasonChoices: { code: string; label: string }[];
}
type Result<T> = { ok: true; data: T } | { ok: false; message: string };

export async function loadRefundReport(q: RefundQuery, fetchFn: typeof fetch = fetch): Promise<Result<RefundReport>> {
  try {
    const s = new URLSearchParams({ from: q.from, to: q.to, view: q.view, pay: q.pay });
    if (q.reason) s.set('reason', q.reason);
    const res = await callBackendResult(`/api/refund-report?${s}`, undefined, fetchFn);
    const b = res.body as (RefundReport & { message?: string }) | null;
    return res.ok && b?.totals ? { ok: true, data: b } : { ok: false, message: b?.message ?? `The server answered with status ${res.status}.` };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : String(e) };
  }
}

const cell = (v: string) => (/^[=+@\t\r]/.test(v) || /^-(?![\d.]+$)/.test(v) ? `'${v}` : v);
const csvLine = (cells: string[]) => cells.map((c) => `"${cell(c).replace(/"/g, '""')}"`).join(',');
const pounds = (m: number) => (m / 100).toFixed(2);

/** The page as the old Export To CSV: the same columns as the table on show. */
export function refundCsv(d: RefundReport): string {
  const lines: string[][] = [];
  if (d.view === 'data') {
    lines.push(['Order Date', 'Order Number', 'Added On', 'Pay Mode', 'Refunded Amount', 'Payment type', 'Refund Reason', 'Refund Notes', 'Refunded ?', 'Refund Date', 'Operator', 'Order Total', 'Brand']);
    for (const r of d.rows ?? []) lines.push([r.orderDate, r.orderName, r.addedOn, r.payMode, pounds(r.amountMinor), r.type, r.reasonLabel, r.notes, r.refunded ? 'Yes' : 'No', r.refundDate, r.operator, pounds(r.orderTotalMinor), r.brand]);
  } else if (d.view === 'reasons') {
    lines.push(['Refund Reasons', 'Refund Amount', 'Count']);
    for (const r of d.reasons ?? []) lines.push([r.label, pounds(r.amountMinor), String(r.count)]);
  } else {
    lines.push(['Brand', 'Sale', 'Refund Amount', 'Percent']);
    for (const b of d.brands ?? []) lines.push([b.brand, pounds(b.saleMinor), pounds(b.refundMinor), b.percent == null ? '' : `${b.percent}%`]);
  }
  return `\uFEFF${lines.map(csvLine).join('\r\n')}\r\n`;
}

export const money = (minor: number) => formatMoney(minor, 'GBP');
export const dmy = (iso: string) => (iso ? iso.split('-').reverse().join('/') : '');
export const VIEW_TITLE: Record<RefundView, string> = { data: 'Refund Data Report', reasons: 'Refund Reasons Report', brands: 'Brand Wise Report' };
