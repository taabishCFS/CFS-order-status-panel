// Calls to the backend order lists. Every call returns { ok: false, message } instead of throwing.
import { callBackendResult } from './backend';

export interface Filters {
  page?: number;
  all?: boolean;
  brand?: string;
  from?: string;
  to?: string;
  q?: string;
  statusId?: number | null;
  takenBy?: string;
  archived?: boolean;
  insurance?: boolean;
  shopOrders?: boolean; // only orders rung up or paid at the shop
  store?: string; // 'all' or a read-only test store's address; empty = this store only
}

export type PayType = 'paid' | 'partial' | 'awaiting' | 'failed';

export interface OrderRow {
  orderId: string;
  shop?: string;
  viewOnly?: boolean; // an order of another store: can be looked at, not opened or changed here
  name: string;
  createdAt: string;
  site: string | null;
  customerName: string | null;
  email: string | null;
  gateway: string | null;
  totalMinor: number;
  currency: string;
  payType: PayType;
  tone: 'red' | 'blue' | null;
  orderStatusId: number | null;
  lineStatuses: (number | null)[];
  orderTakenBy: string | null;
  orderSource: string | null;
  repeatCustomer: boolean;
  archived: boolean;
}

export interface OrderListData {
  rows: OrderRow[];
  total: number;
  page: number;
  pageCount: number;
  capped: boolean;
  stores?: { shop: string; count: number }[]; // other stores with orders, for the Store filter
}

export interface LineRow {
  lineId: string;
  shop?: string;
  viewOnly?: boolean; // a line of another store: can be looked at, not ticked or changed here
  orderLineIds?: string[];
  orderId: string;
  orderName: string;
  orderCreatedAt: string;
  site: string | null;
  brand: string;
  product: string;
  variantTitle: string | null;
  sku: string | null;
  quantity: number;
  priceMinor: number;
  currency: string;
  lineStatusId: number | null;
  expectedDate: string | null;
  deliveryOutcome: string | null;
  supplierInvoicePaid: boolean;
  stockTint?: 'yellow' | 'red' | null;
  stockDueDate?: string | null;
}

export interface LineListData {
  rows: LineRow[];
  summary: { lines: number; orders: number; units: number };
  total: number;
  page: number;
  pageCount: number;
  capped: boolean;
}

export type Result<T> = ({ ok: true } & T) | { ok: false; message: string };

export function buildQuery(f: Filters): string {
  const parts: string[] = [];
  const add = (key: string, value: string | number | null | undefined) => {
    if (value !== undefined && value !== null && value !== '') parts.push(`${key}=${encodeURIComponent(String(value))}`);
  };
  add('page', f.page);
  if (f.all) add('all', 1);
  add('brand', f.brand);
  add('from', f.from);
  add('to', f.to);
  add('q', f.q);
  add('statusId', f.statusId);
  add('takenBy', f.takenBy);
  if (f.archived) add('archived', 1);
  if (f.insurance) add('insurance', 1);
  if (f.shopOrders) add('shopOrders', 1);
  add('store', f.store);
  return parts.length ? `?${parts.join('&')}` : '';
}

async function call<T>(path: string, init: RequestInit | undefined, fetchFn: typeof fetch, explain: Record<string, string> = {}): Promise<Result<T>> {
  try {
    const res = await callBackendResult(path, init, fetchFn);
    if (res.ok) return { ok: true, ...(res.body as T) } as Result<T>;
    const body = res.body as { error?: string; message?: string } | null;
    const code = body?.error;
    // A written explanation wins over the bare code (for example mixed_stores: "Tick the rows of one store at a time.").
    return { ok: false, message: (code && explain[code]) || body?.message || code || `The server answered with status ${res.status}` };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : String(e) };
  }
}

export async function loadOrderList(f: Filters, fetchFn: typeof fetch = fetch): Promise<{ ok: true; data: OrderListData } | { ok: false; message: string }> {
  const res = await call<OrderListData>(`/api/order-list${buildQuery(f)}`, undefined, fetchFn);
  if (!res.ok) return res;
  const { ok: _ok, ...data } = res;
  return { ok: true, data: data as OrderListData };
}

export async function loadLineList(f: Filters, fetchFn: typeof fetch = fetch): Promise<{ ok: true; data: LineListData } | { ok: false; message: string }> {
  const res = await call<LineListData>(`/api/line-list${buildQuery(f)}`, undefined, fetchFn);
  if (!res.ok) return res;
  const { ok: _ok, ...data } = res;
  return { ok: true, data: data as LineListData };
}

export const loadBrands = (fetchFn: typeof fetch = fetch) => call<{ brands: string[] }>('/api/brands', undefined, fetchFn);

export const archiveOrders = (orderIds: string[], archived: boolean, fetchFn: typeof fetch = fetch) =>
  call<{ count: number }>(
    '/api/orders/archive',
    { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ orderIds, archived }) },
    fetchFn,
    { staff_not_verified: 'Only a verified staff member can archive or restore orders.' },
  );

export interface ExportLink {
  url: string;
  filename: string;
}

// A short-lived download link for Export 2 (supplier chase-up sheet) or 3 (per-brand ordering sheet), covering every line the filters match.
export async function loadExportLink(kind: 1 | 2 | 3, f: Filters, fetchFn: typeof fetch = fetch): Promise<{ ok: true; data: ExportLink } | { ok: false; message: string }> {
  const filters = buildQuery({ ...f, page: undefined, all: false });
  const res = await call<ExportLink>(`/api/line-export?kind=${kind}${filters ? `&${filters.slice(1)}` : ''}`, undefined, fetchFn, {
    staff_not_verified: 'Only a verified staff member can download exports.',
  });
  if (!res.ok) return res;
  const { ok: _ok, ...data } = res;
  return { ok: true, data: data as ExportLink };
}
