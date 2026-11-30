// The Clearance Ordered Items page. Every call returns { ok: false, message } instead of throwing.
import { callBackendResult } from './backend';

export const STORE = '__store';

export interface ClearanceRow {
  lineId: string; orderId: string; orderName: string; orderDate: string; store: boolean; brand: string | null; product: string;
  options: string | null; sku: string | null; quantity: number; expectedDate: string | null; statusId: number | null;
}
export interface ClearanceList { rows: ClearanceRow[]; total: number; page: number; pageCount: number; size: number; brands: string[]; capped: boolean }
export interface ClearanceQuery { brand: string; status: string; q: string; page: number; all: boolean }

type Result<T> = { ok: true; data: T } | { ok: false; message: string };
type Body = { message?: string } | null;
const explain = (status: number, b: Body) => b?.message || `The server answered with status ${status}.`;
const failure = (e: unknown) => ({ ok: false as const, message: e instanceof Error ? e.message : String(e) });

export function clearanceSearch(q: ClearanceQuery): string {
  const s = new URLSearchParams();
  for (const k of ['brand', 'status', 'q'] as const) if (q[k].trim()) s.set(k, q[k].trim());
  if (q.all) s.set('all', '1');
  else if (q.page > 1) s.set('page', String(q.page));
  return s.toString();
}

export async function loadClearance(q: ClearanceQuery, fetchFn: typeof fetch = fetch): Promise<Result<ClearanceList>> {
  try {
    const res = await callBackendResult(`/api/clearance-items?${clearanceSearch(q)}`, undefined, fetchFn);
    const b = res.body as (ClearanceList & Body) | null;
    return res.ok && Array.isArray(b?.rows) ? { ok: true, data: b as ClearanceList } : { ok: false, message: explain(res.status, b) };
  } catch (e) {
    return failure(e);
  }
}

export async function clearanceLink(q: ClearanceQuery, fetchFn: typeof fetch = fetch): Promise<Result<{ url: string }>> {
  try {
    const s = new URLSearchParams(clearanceSearch({ ...q, page: 1, all: false }));
    s.set('kind', 'clearance-items');
    const res = await callBackendResult(`/api/delivery-export?${s}`, undefined, fetchFn);
    const b = res.body as ({ url?: string } & Body) | null;
    return res.ok && typeof b?.url === 'string' ? { ok: true, data: { url: b.url } } : { ok: false, message: explain(res.status, b) };
  } catch (e) {
    return failure(e);
  }
}
