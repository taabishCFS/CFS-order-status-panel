// The Credit Note page. Every call returns { ok: false, message } instead of throwing.
import { callBackendResult } from './backend';

export interface CreditRow {
  id: number; orderId: string; orderName: string; removed: boolean; product: string | null; options: string | null; sku: string | null;
  brand: string | null; quantity: number | null; unitCostMinor: number | null; amountMinor: number; statusId: number | null;
  received: boolean; receivedAt: string | null; receivedBy: string | null; used: boolean; usedBy: string | null; updatedByName: string | null;
}
export interface CreditList {
  rows: CreditRow[]; total: number; page: number; pageCount: number; size: number; pendingMinor: number;
  brands: { brand: string; count: number }[]; statuses: { statusId: number; label: string; count: number }[];
  capped: boolean; costLookup: 'ok' | 'unavailable';
}
export interface CreditQuery { brand: string; status: string; q: string; page: number; all: boolean }

type Result<T> = { ok: true; data: T } | { ok: false; message: string };
const MESSAGES: Record<string, string> = {
  staff_not_verified: 'Only signed-in staff can change credit notes.',
  bad_amount: 'Type the credit amount in pounds and pence, like 125.50.',
  nothing_selected: 'Tick the credit notes first.',
  not_found: 'That credit note was not found. Press Refresh.',
};
type Body = { error?: string; message?: string } | null;
const explain = (status: number, b: Body) => (b?.error && MESSAGES[b.error]) || b?.message || `The server answered with status ${status}.`;
const failure = (e: unknown) => ({ ok: false as const, message: e instanceof Error ? e.message : String(e) });
const post = (body: unknown) => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

export function creditSearch(q: CreditQuery): string {
  const s = new URLSearchParams();
  for (const k of ['brand', 'status', 'q'] as const) if (q[k].trim()) s.set(k, q[k].trim());
  if (q.all) s.set('all', '1');
  else if (q.page > 1) s.set('page', String(q.page));
  return s.toString();
}

export async function loadCredits(q: CreditQuery, fetchFn: typeof fetch = fetch): Promise<Result<CreditList>> {
  try {
    const res = await callBackendResult(`/api/credit-notes?${creditSearch(q)}`, undefined, fetchFn);
    const b = res.body as (CreditList & Body) | null;
    return res.ok && Array.isArray(b?.rows) ? { ok: true, data: b as CreditList } : { ok: false, message: explain(res.status, b) };
  } catch (e) {
    return failure(e);
  }
}

async function send(body: unknown, fetchFn: typeof fetch): Promise<Result<{ count?: number }>> {
  try {
    const res = await callBackendResult('/api/credit-notes', post(body), fetchFn);
    const b = res.body as ({ ok?: boolean; count?: number } & Body) | null;
    return res.ok && b?.ok === true ? { ok: true, data: { count: b.count } } : { ok: false, message: explain(res.status, b) };
  } catch (e) {
    return failure(e);
  }
}

export const saveAmount = (id: number, amount: string, fetchFn: typeof fetch = fetch) => send({ id, amount }, fetchFn);
export const markReceived = (ids: number[], fetchFn: typeof fetch = fetch) => send({ received: ids }, fetchFn);
export const markUsed = (id: number, value: boolean, fetchFn: typeof fetch = fetch) => send({ used: id, value }, fetchFn);

export async function creditsLink(q: CreditQuery, fetchFn: typeof fetch = fetch): Promise<Result<{ url: string }>> {
  try {
    const s = new URLSearchParams(creditSearch({ ...q, page: 1, all: false }));
    s.set('kind', 'credit-notes');
    const res = await callBackendResult(`/api/delivery-export?${s}`, undefined, fetchFn);
    const b = res.body as ({ url?: string } & Body) | null;
    return res.ok && typeof b?.url === 'string' ? { ok: true, data: { url: b.url } } : { ok: false, message: explain(res.status, b) };
  } catch (e) {
    return failure(e);
  }
}
