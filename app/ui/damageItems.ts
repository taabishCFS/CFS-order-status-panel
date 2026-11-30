// Damage photos: the order page's Damage Items box and the Damage Item(s) page. Every call returns { ok: false, message } instead of throwing.
import { callBackendResult } from './backend';

export interface DamageRow {
  id: number; orderId: string; orderName: string; lineId: string; title: string; sku: string | null; brand: string | null;
  qty: number; reason: string | null; fileId: string; url: string | null; addedBy: string; createdAt: string;
}
export interface DamageList { rows: DamageRow[]; total: number; page: number; pageCount: number; size: number; brands: string[]; capped: boolean }
export interface DamageQuery { brand: string; q: string; page: number; all: boolean }

type Result<T> = { ok: true; data: T } | { ok: false; message: string };
const MESSAGES: Record<string, string> = {
  staff_not_verified: 'Only signed-in staff can add or delete damage photos.',
  not_image: 'Pick a photo (JPG, PNG, GIF, WEBP or HEIC).',
  too_big: 'That photo is too big. Pick one under 20 MB.',
  no_item: 'Pick the damaged item.',
  bad_qty: 'Pick how many are damaged.',
  no_photo: 'Pick a photo of the damage.',
  too_many: 'That is more than the order has of this item.',
  nothing_selected: 'Tick the damage records first.',
  not_found: 'Those records were not found. Press Refresh.',
};
type Body = { error?: string; message?: string } | null;
const explain = (status: number, b: Body) =>
  (b?.error === 'shopify' && b.message ? `Shopify said: ${b.message}` : '') || (b?.error && MESSAGES[b.error]) || b?.message || `The server answered with status ${status}.`;
const failure = (e: unknown) => ({ ok: false as const, message: e instanceof Error ? e.message : String(e) });
const post = (body: unknown) => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

async function call<T>(path: string, init: RequestInit | undefined, pick: (b: Record<string, unknown>) => T | null, fetchFn: typeof fetch): Promise<Result<T>> {
  try {
    const res = await callBackendResult(path, init, fetchFn);
    const b = res.body as (Record<string, unknown> & Body) | null;
    const data = res.ok && b ? pick(b) : null;
    return data !== null ? { ok: true, data } : { ok: false, message: explain(res.status, b) };
  } catch (e) {
    return failure(e);
  }
}

export const loadOrderDamage = (orderNumericId: string, fetchFn: typeof fetch = fetch) =>
  call(`/api/orders/${orderNumericId}/damage`, undefined, (b) => (Array.isArray(b.items) ? (b.items as DamageRow[]) : null), fetchFn);

/** Uploads the photo to Shopify, then records the damage. */
export async function addDamage(orderNumericId: string, form: { lineId: string; qty: number; reason: string }, file: File, fetchFn: typeof fetch = fetch): Promise<Result<DamageRow>> {
  const path = `/api/orders/${orderNumericId}/damage`;
  const staged = await call(path, post({ stage: { filename: file.name, mimeType: file.type, size: file.size } }), (b) => (b.target ? (b.target as { url: string; resourceUrl: string; parameters: { name: string; value: string }[] }) : null), fetchFn);
  if (!staged.ok) return staged;
  try {
    const body = new FormData();
    for (const p of staged.data.parameters) body.append(p.name, p.value);
    body.append('file', file);
    const up = await fetchFn(staged.data.url, { method: 'POST', body });
    if (!up.ok) return { ok: false, message: `The photo could not be uploaded (status ${up.status}). Try again.` };
  } catch (e) {
    return failure(e);
  }
  return call(path, post({ add: { ...form, resourceUrl: staged.data.resourceUrl, filename: file.name } }), (b) => (b.item ? (b.item as DamageRow) : null), fetchFn);
}

export function damageSearch(q: DamageQuery): string {
  const s = new URLSearchParams();
  if (q.brand.trim()) s.set('brand', q.brand.trim());
  if (q.q.trim()) s.set('q', q.q.trim());
  if (q.all) s.set('all', '1');
  else if (q.page > 1) s.set('page', String(q.page));
  return s.toString();
}

export const loadDamage = (q: DamageQuery, fetchFn: typeof fetch = fetch) =>
  call(`/api/damage-items?${damageSearch(q)}`, undefined, (b) => (Array.isArray(b.rows) ? (b as unknown as DamageList) : null), fetchFn);

export const removeDamage = (ids: number[], fetchFn: typeof fetch = fetch) =>
  call('/api/damage-items', post({ remove: ids }), (b) => (typeof b.count === 'number' ? b.count : null), fetchFn);
