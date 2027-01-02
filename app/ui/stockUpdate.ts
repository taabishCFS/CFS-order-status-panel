// The Stock update page: the switch and target stores, a stock list previewed against each store, and the runs. Calls return { ok: false, message }
// instead of throwing.
import { callBackendResult } from './backend';
import { MAX_IMPORT_BYTES, splitCsv } from './brandTermsImport';

export { MAX_IMPORT_BYTES };

export interface StoreInfo { shop: string; name: string; isHub: boolean; readOnly: boolean }
export interface RunInfo {
  id: string; targetShop: string; brand: string; by: string | null; status: 'running' | 'done' | 'failed' | 'interrupted';
  counts: Record<string, number> | null; result: { quantities: number; metafields: number; cleared?: number; failedCount: number; failed: { what: string; message: string }[] } | null;
  error: string | null; startedAt: string; finishedAt: string | null;
}
export interface StockState { on: boolean; targets: string[]; stores: StoreInfo[]; runs: RunInfo[] }
export interface Before { qty: number; status: string; dueDate: string; delivery: string }
export interface ChangeRow { variantId: string; sku: string; title: string; code: string; before: Before; qty: number | null; status: string; dueDate: string; delivery: string | null; write: Record<string, unknown> }
export interface StorePreview {
  shop: string; readOnly: boolean; error?: string; matchKey?: string; counts?: Record<string, number>; changes?: ChangeRow[];
  skipped?: { sku: string; title: string; reason: string }[]; notInList?: { sku: string; title: string; code: string; reason: string }[];
  notInShopify?: { code: string; onHand: string; status: string }[];
}
export interface Preview { supplier: { id: string; name: string; vendors: string[]; deliveryTime: string }; on: boolean; stores: StorePreview[] }

type Body = { error?: string; message?: string } | null;
const EXPLAIN: Record<string, string> = {
  staff_not_verified: 'Only a verified staff member can update stock.',
  no_permission: 'You do not have permission to update stock. Ask a manager.',
};
const explain = (status: number, body: Body): string => (body?.error && (body.message ?? EXPLAIN[body.error])) || `The server answered with status ${status}.`;
const failure = (e: unknown) => ({ ok: false as const, message: e instanceof Error ? e.message : String(e) });
type Result<T> = { ok: true; data: T } | { ok: false; message: string };

export async function loadStock(fetchFn: typeof fetch = fetch): Promise<Result<StockState>> {
  try {
    const res = await callBackendResult('/api/stock-update', undefined, fetchFn);
    const b = res.body as (Partial<StockState> & Body) | null;
    return res.ok && Array.isArray(b?.stores) ? { ok: true, data: { on: Boolean(b.on), targets: b.targets ?? [], stores: b.stores, runs: b.runs ?? [] } } : { ok: false, message: explain(res.status, b) };
  } catch (e) { return failure(e); }
}

export const post = async <T,>(payload: unknown, pick: (b: T) => boolean, fetchFn: typeof fetch): Promise<Result<T>> => {
  try {
    const res = await callBackendResult('/api/stock-update', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) }, fetchFn);
    const b = res.body as (T & Body) | null;
    return res.ok && b && pick(b) ? { ok: true, data: b } : { ok: false, message: explain(res.status, b) };
  } catch (e) { return failure(e); }
};

export const saveStockSwitch = (on: boolean, targets: string[], fetchFn: typeof fetch = fetch) =>
  post<{ ok: boolean }>({ settings: { on, targets } }, (b) => b.ok === true, fetchFn);
export const previewStockList = (supplierId: string, records: Record<string, string>[], fetchFn: typeof fetch = fetch) =>
  post<Preview>({ preview: { supplierId, records } }, (b) => Array.isArray(b.stores), fetchFn);
/** The same preview and run, for a stock list that arrived by email: the server reads the stored file with its column mapping. */
export const previewStockFile = (fileId: string, fetchFn: typeof fetch = fetch) => post<Preview>({ preview: { fileId } }, (b) => Array.isArray(b.stores), fetchFn);
export const startStockFile = (fileId: string, emailSupplier = false, fetchFn: typeof fetch = fetch) => post<{ runs: string[] }>({ start: { fileId, emailSupplier } }, (b) => Array.isArray(b.runs), fetchFn);
export const startStockUpdate = (supplierId: string, records: Record<string, string>[], fetchFn: typeof fetch = fetch) =>
  post<{ runs: string[] }>({ start: { supplierId, records } }, (b) => Array.isArray(b.runs), fetchFn);

/** A stock list saved as CSV: the first row is the headings. Returns one object per row. */
export function parseStockCsv(text: string): { ok: true; records: Record<string, string>[] } | { ok: false; message: string } {
  const all = splitCsv(text);
  const head = (all[0] ?? []).map((h) => h.trim());
  if (!head.some((h) => h.trim() !== '')) return { ok: false, message: 'The file is empty. Save the stock list as CSV and try again.' };
  const records: Record<string, string>[] = [];
  for (const cells of all.slice(1)) {
    if (cells.every((c) => c.trim() === '')) continue;
    const rec: Record<string, string> = {};
    head.forEach((h, i) => { if (h) rec[h] = (cells[i] ?? '').trim(); });
    records.push(rec);
  }
  return records.length ? { ok: true, records } : { ok: false, message: 'The file has no rows under the headings.' };
}

export const RUN_TEXT: Record<RunInfo['status'], string> = { running: 'Running', done: 'Done', failed: 'Failed', interrupted: 'Interrupted' };
/** One line about a finished run. */
export function runSummary(r: RunInfo): string {
  if (r.error) return r.error;
  if (!r.result) return r.counts ? `${r.counts.changed ?? 0} variants to change…` : 'Starting…';
  const bits = [`${r.result.quantities} quantities`, `${r.result.metafields} status fields`];
  if (r.result.cleared) bits.push(`${r.result.cleared} order-ahead fields cleared`);
  if (r.result.failedCount) bits.push(`${r.result.failedCount} refused by Shopify`);
  return `Saved ${bits.join(', ')}.`;
}
