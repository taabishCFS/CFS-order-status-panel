// The Stores page: every store the app works with, and which one is the hub.
import { callBackendResult } from './backend';

export type StoreRow = { shop: string; name: string; siteCode: string | null; isHub: boolean; linked: boolean; installed: boolean; readOnly: boolean; orders: number; lastOrderAt: string | null };
type Body = { stores?: StoreRow[]; sites?: string[]; error?: string; message?: string } | null;

const failure = (e: unknown) => ({ ok: false as const, message: e instanceof Error ? e.message : String(e) });
const explain = (status: number, body: Body): string => (body?.error === 'no_permission' || body?.error === 'bad_request') && body.message
  ? body.message
  : body?.error === 'staff_not_verified' ? 'Only a verified staff member can change stores.' : `The server answered with status ${status}.`;

export async function loadStores(fetchFn: typeof fetch = fetch): Promise<{ ok: true; stores: StoreRow[]; sites: string[] } | { ok: false; message: string }> {
  try {
    const res = await callBackendResult('/api/stores', undefined, fetchFn);
    const b = res.body as Body;
    return res.ok && Array.isArray(b?.stores) ? { ok: true, stores: b.stores, sites: b.sites ?? [] } : { ok: false, message: explain(res.status, b) };
  } catch (e) {
    return failure(e);
  }
}

/** Adds a site (a brand of shop) with its email details. Returns the new list of sites. */
export async function addSiteRow(site: { code: string; name: string; domain: string }, fetchFn: typeof fetch = fetch): Promise<{ ok: true; stores: StoreRow[]; sites: string[]; code: string } | { ok: false; message: string }> {
  try {
    const res = await callBackendResult('/api/stores', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ addSite: site }) }, fetchFn);
    const b = res.body as (Body & { code?: string }) | null;
    return res.ok && Array.isArray(b?.stores) && typeof b?.code === 'string' ? { ok: true, stores: b.stores, sites: b.sites ?? [], code: b.code } : { ok: false, message: explain(res.status, b) };
  } catch (e) {
    return failure(e);
  }
}

export async function saveStoreRow(change: { shop: string; name?: string; siteCode?: string; isHub?: boolean; linked?: boolean }, fetchFn: typeof fetch = fetch): Promise<{ ok: true; stores: StoreRow[]; setup?: { moved: number; kept: number } | null } | { ok: false; message: string }> {
  try {
    const res = await callBackendResult('/api/stores', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(change) }, fetchFn);
    const b = res.body as Body;
    return res.ok && Array.isArray(b?.stores) ? { ok: true, stores: b.stores, setup: (b as { setup?: { moved: number; kept: number } | null }).setup } : { ok: false, message: explain(res.status, b) };
  } catch (e) {
    return failure(e);
  }
}

/** "3 days ago"-style text for the last order, or "No orders yet". */
export function lastOrderText(iso: string | null, now = Date.now()): string {
  if (!iso) return 'No orders yet';
  const days = Math.floor((now - new Date(iso).getTime()) / 86400000);
  return days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : `${days} days ago`;
}

export const QUIET_HOURS = 48;

/** Linked, installed stores that have had orders but none for QUIET_HOURS: their order webhooks may have stopped. */
export function quietStores(stores: StoreRow[], now = Date.now()): StoreRow[] {
  return stores.filter((s) => s.linked && s.installed && s.orders > 0 && s.lastOrderAt !== null && now - new Date(s.lastOrderAt).getTime() > QUIET_HOURS * 3600000);
}
