// The Stock screen's free stock list: items we already own that can be given to an order. Every call returns { ok: false, message } instead of throwing.
import { callBackendResult } from './backend';

export type StockView = 'available' | 'used' | 'all' | 'active' | 'inactive';

export interface FreeStockItem {
  id: string;
  seq?: number; // the running number shown in red (FSS + this is the default warehouse code)
  createdAt?: string;
  itemType: string;
  sourceOrder: string;
  brand: string;
  productName: string;
  qty: number;
  productCode: string;
  warehouseCode: string;
  rma: string;
  remarks: string;
  cost: string; // pounds as text, "" when not known
  creditFoc: string;
  status: string;
  collection: string;
  addedByName: string | null;
  allocatedTo: string[]; // orders it was given to, e.g. "#1038 x2"
  allocations?: { id: string; orderId: string; orderName: string; qty: number }[]; // the same, with what the red cross needs to take one back
  isActive?: boolean;
  collected?: boolean; // send-back-to-supplier items: the supplier has collected it
}

export interface FreeStockPage {
  items: FreeStockItem[];
  total: number;
  page: number;
  pageCount: number;
  itemTypes: string[];
  brands?: string[];
  counts?: { available: number; used: number; all: number; active: number; inactive: number; instock: number; zero: number };
}

export interface FreeStockInput {
  itemType?: string; // blank means free stock
  brand: string;
  productName: string;
  productCode: string;
  qty: string;
  cost: string;
  sourceOrder: string;
  remarks: string;
}

export const VIEW_OPTIONS: { value: StockView; label: string }[] = [
  { value: 'available', label: 'In stock' },
  { value: 'used', label: 'Used up' },
  { value: 'all', label: 'All' },
];

const EXPLAIN: Record<string, string> = {
  staff_not_verified: 'Only a verified staff member can change stock.',
  too_many_rows: 'Please import at most 5000 rows at a time.',
  bad_request: 'That stock item could not be used.',
  not_found: 'That stock item no longer exists. Reload the page.',
  allocated: 'This item has been given to an order, so it cannot be deleted. Take it back from the order first.',
  bad_order: 'Invalid Order No.',
  no_stock: 'That stock item no longer exists. Reload the page.',
  inactive: 'That item is in Inactive. Make it active first.',
  no_line_for_code: 'That order has no item with this product code.',
  no_match: 'That stock is a different product from that order item.',
  not_enough: 'There is not enough of that stock left. Someone may have just used it. Reload the page.',
  other_kind: 'That order item already has the other kind of stock (container). Take that back first.',
  too_many_for_line: 'That is more than the order ordered, counting what it already has.',
};
const explain = (status: number, body: { error?: string; message?: string } | null) => body?.message || (body?.error && EXPLAIN[body.error]) || `The server answered with status ${status}.`;
const failure = (e: unknown) => ({ ok: false as const, message: e instanceof Error ? e.message : String(e) });

export async function loadFreeStock(
  params: { search?: string; view?: StockView; type?: string; group?: 'free' | 'other'; brand?: string; collection?: string; status?: string; creditFoc?: string; qty?: 'instock' | 'zero' | ''; page?: number },
  fetchFn: typeof fetch = fetch,
): Promise<{ ok: true; data: FreeStockPage } | { ok: false; message: string }> {
  const q = new URLSearchParams();
  if (params.search?.trim()) q.set('search', params.search.trim());
  if (params.view) q.set('view', params.view);
  if (params.type) q.set('type', params.type);
  if (params.group) q.set('group', params.group);
  if (params.brand) q.set('brand', params.brand);
  if (params.collection) q.set('collection', params.collection);
  if (params.status) q.set('status', params.status);
  if (params.creditFoc) q.set('creditFoc', params.creditFoc);
  if (params.qty) q.set('qty', params.qty);
  if (params.page && params.page > 1) q.set('page', String(params.page));
  try {
    const res = await callBackendResult(`/api/free-stock${q.toString() ? `?${q}` : ''}`, undefined, fetchFn);
    const body = res.body as (Partial<FreeStockPage> & { error?: string }) | null;
    return res.ok && Array.isArray(body?.items) ? { ok: true, data: body as FreeStockPage } : { ok: false, message: explain(res.status, body) };
  } catch (e) {
    return failure(e);
  }
}

export async function addFreeStock(item: FreeStockInput, fetchFn: typeof fetch = fetch): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    const res = await callBackendResult('/api/free-stock', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ item }) }, fetchFn);
    const body = res.body as { error?: string; message?: string } | null;
    return res.ok ? { ok: true } : { ok: false, message: explain(res.status, body) };
  } catch (e) {
    return failure(e);
  }
}

/** Every field of a stock record as the edit form holds it (all text). */
export interface FreeStockEdit extends FreeStockInput {
  itemType: string;
  warehouseCode: string;
  rma: string;
  creditFoc: string;
  status: string;
  collection: string;
}

/** The edit form's starting values for a listed item. */
export const editFrom = (it: FreeStockItem): FreeStockEdit => ({
  itemType: it.itemType, brand: it.brand, productName: it.productName, productCode: it.productCode, qty: String(it.qty), cost: it.cost,
  sourceOrder: it.sourceOrder, warehouseCode: it.warehouseCode, rma: it.rma, remarks: it.remarks, creditFoc: it.creditFoc, status: it.status, collection: it.collection,
});

/** Correct a stock record. Quantity 0 marks it used up. */
export async function updateFreeStock(id: string, item: FreeStockEdit, fetchFn: typeof fetch = fetch): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    const res = await callBackendResult('/api/free-stock', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id, item }) }, fetchFn);
    const body = res.body as { error?: string; message?: string } | null;
    return res.ok ? { ok: true } : { ok: false, message: explain(res.status, body) };
  } catch (e) {
    return failure(e);
  }
}

/** Delete a stock record for good. */
export async function deleteFreeStock(id: string, fetchFn: typeof fetch = fetch): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    const res = await callBackendResult('/api/free-stock', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id, remove: true }) }, fetchFn);
    const body = res.body as { error?: string; message?: string } | null;
    return res.ok ? { ok: true } : { ok: false, message: explain(res.status, body) };
  } catch (e) {
    return failure(e);
  }
}

/** A blank form. */
export const emptyInput = (): FreeStockInput => ({ brand: '', productName: '', productCode: '', qty: '1', cost: '', sourceOrder: '', remarks: '' });

/** What is wrong with the form, or null when it can be saved. A quick check before asking the server. */
export function inputProblem(i: FreeStockInput, minQty = 1): string | null {
  if (!i.brand.trim()) return 'Enter the brand.';
  if (!i.productCode.trim()) return 'Enter the product code.';
  if (!/^\d+$/.test(i.qty.trim()) || Number(i.qty) < minQty) return `The quantity must be a whole number, ${minQty} or more.`;
  if (i.cost.trim() && !/^[£\s]*\d[\d,]*(\.\d{1,2})?\s*$/.test(i.cost)) return 'The cost must be an amount like 12.50.';
  return null;
}

/** The two kinds of non-free stock the SBTS / Display screen holds. */
export const SBTS_TYPES: { value: string; label: string }[] = [
  { value: 'SBTS', label: 'Send Back To Supplier' },
  { value: 'Display', label: 'Display' },
];

/** What the screen calls a stock type: "SBTS" reads "Send Back To Supplier". */
export const typeLabel = (type: string): string => SBTS_TYPES.find((t) => t.value === type)?.label ?? type;

/** Mark items collected by the supplier (true) or put them back as not collected (false). Returns how many changed. */
export async function markCollected(ids: string[], collected: boolean, fetchFn: typeof fetch = fetch): Promise<{ ok: true; changed: number } | { ok: false; message: string }> {
  try {
    const res = await callBackendResult('/api/free-stock', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ids, collected }) }, fetchFn);
    const body = res.body as { changed?: number; error?: string; message?: string } | null;
    return res.ok && typeof body?.changed === 'number' ? { ok: true, changed: body.changed } : { ok: false, message: explain(res.status, body) };
  } catch (e) {
    return failure(e);
  }
}

/** Remove several items at once. Items given to an order are kept; `kept` says how many. */
export async function removeMany(ids: string[], fetchFn: typeof fetch = fetch): Promise<{ ok: true; removed: number; kept: number } | { ok: false; message: string }> {
  try {
    const res = await callBackendResult('/api/free-stock', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ids, removeMany: true }) }, fetchFn);
    const body = res.body as { removed?: number; kept?: number; error?: string; message?: string } | null;
    return res.ok && typeof body?.removed === 'number' ? { ok: true, removed: body.removed, kept: body.kept ?? 0 } : { ok: false, message: explain(res.status, body) };
  } catch (e) {
    return failure(e);
  }
}

/** Put removed (Inactive) items back on the Active list. */
export async function makeActive(ids: string[], fetchFn: typeof fetch = fetch): Promise<{ ok: true; changed: number } | { ok: false; message: string }> {
  try {
    const res = await callBackendResult('/api/free-stock', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ids, active: true }) }, fetchFn);
    const body = res.body as { removed?: number; error?: string; message?: string } | null;
    return res.ok && typeof body?.removed === 'number' ? { ok: true, changed: body.removed } : { ok: false, message: explain(res.status, body) };
  } catch (e) {
    return failure(e);
  }
}

/** The old ALLOCATE: give `qty` of a stock row to the order typed by its number. */
export async function allocateToOrder(id: string, orderNo: string, qty: number, fetchFn: typeof fetch = fetch): Promise<{ ok: true; orderName: string } | { ok: false; message: string }> {
  try {
    const res = await callBackendResult('/api/free-stock', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id, allocate: { orderNo, qty } }) }, fetchFn);
    const body = res.body as { orderName?: string; error?: string; message?: string } | null;
    return res.ok && typeof body?.orderName === 'string' ? { ok: true, orderName: body.orderName } : { ok: false, message: explain(res.status, body) };
  } catch (e) {
    return failure(e);
  }
}

/** Take one allocation back from the stock list (the red cross): the quantity returns to the stock row. */
export async function takeBack(orderGid: string, allocationId: string, fetchFn: typeof fetch = fetch): Promise<{ ok: true } | { ok: false; message: string }> {
  const orderNo = String(orderGid).split('/').pop();
  try {
    const res = await callBackendResult(`/api/orders/${orderNo}/stock`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'remove', allocationId }) }, fetchFn);
    const body = res.body as { error?: string; message?: string } | null;
    return res.ok ? { ok: true } : { ok: false, message: explain(res.status, body) };
  } catch (e) {
    return failure(e);
  }
}

/** A sentence for what a bulk remove did. */
export const removedText = (removed: number, kept: number): string => `Moved ${removed} item${removed === 1 ? '' : 's'} to Inactive.${kept ? ` ${kept} could not be moved.` : ''}`;

/** "CFS331081-1|CFS335797-2" as the old list shows it: one line per order, "CFS331081 (1)". */
export const sourceLines = (sourceOrder: string): string[] =>
  String(sourceOrder ?? '').split('|').map((e) => e.trim()).filter(Boolean).map((e) => { const m = /^(.+)-(\d+)$/.exec(e); return m ? `${m[1]} (${m[2]})` : e; });

/** The day a stock row was added, dd/mm/yyyy (UK), for the orange date under the type. */
export const addedOn = (iso?: string): string => {
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString('en-GB', { timeZone: 'Europe/London' }) : '';
};

/** The old SBTS / Display lists. */
export const SBTS_STATUSES = ['Closed', 'Open', 'Open Need to back'];
export const CREDIT_FOC = ['Credit', 'Foc', 'NA'];
