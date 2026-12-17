// Store setup (Settings page): the default site, the brand list and copying from the hub store.
import { callBackendResult } from './backend';

type Body = { error?: string; message?: string; [k: string]: unknown } | null;
const explain = (status: number, body: Body): string =>
  body?.error === 'no_permission' || body?.error === 'bad_request' || body?.error === 'failed' ? String(body.message ?? 'That did not work.')
  : body?.error === 'not_allowed' ? 'Copying is not set up for this store (the hub store address is missing on the server).'
  : body?.error === 'staff_not_verified' ? 'Only a verified staff member can change this.' : `The server answered with status ${status}.`;
const failure = (e: unknown) => ({ ok: false as const, message: e instanceof Error ? e.message : String(e) });

export type StoreSetup = { defaultSite: string | null; sites: string[]; hub: boolean; brands: number };
export type CopyBrands = { copied: { terms: number; discounts: number; contacts: number }; skipped: number };
export type CopyPermissions = { copied: number; unmatched: string[] };

async function post<T>(payload: object, fetchFn: typeof fetch): Promise<({ ok: true } & T) | { ok: false; message: string }> {
  try {
    const res = await callBackendResult('/api/store-setup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) }, fetchFn);
    return res.ok ? ({ ok: true, ...(res.body as object) } as { ok: true } & T) : { ok: false, message: explain(res.status, res.body as Body) };
  } catch (e) {
    return failure(e);
  }
}

export async function loadStoreSetup(fetchFn: typeof fetch = fetch): Promise<({ ok: true } & StoreSetup) | { ok: false; message: string }> {
  try {
    const res = await callBackendResult('/api/store-setup', undefined, fetchFn);
    const body = res.body as Partial<StoreSetup> | null;
    return res.ok && Array.isArray(body?.sites) ? { ok: true, ...(body as StoreSetup) } : { ok: false, message: explain(res.status, res.body as Body) };
  } catch (e) {
    return failure(e);
  }
}

export const saveDefaultSite = (site: string, fetchFn: typeof fetch = fetch) => post<{ site: string | null }>({ action: 'site', site }, fetchFn);
export const refreshBrands = (fetchFn: typeof fetch = fetch) => post<{ vendors: number }>({ action: 'refresh' }, fetchFn);
export const copyBrandsFromHub = (fetchFn: typeof fetch = fetch) => post<CopyBrands>({ action: 'copy_brands' }, fetchFn);
export const copyPermissionsFromHub = (fetchFn: typeof fetch = fetch) => post<CopyPermissions>({ action: 'copy_permissions' }, fetchFn);

export const copyBrandsText = (r: CopyBrands): string => {
  const n = r.copied.terms + r.copied.discounts + r.copied.contacts;
  return n === 0 ? 'Nothing to copy: this store already has settings for every brand it shares with the hub store, or the hub has none for them.'
    : `Copied ${r.copied.terms} payment term${r.copied.terms === 1 ? '' : 's'}, ${r.copied.discounts} discount set${r.copied.discounts === 1 ? '' : 's'} and ${r.copied.contacts} supplier contact${r.copied.contacts === 1 ? '' : 's'}. Brands that already had a setting here were left alone.`;
};
export const copyPermissionsText = (r: CopyPermissions): string =>
  `Copied permissions for ${r.copied} staff member${r.copied === 1 ? '' : 's'}.${r.unmatched.length ? ` Not copied (they have not opened the app on this store yet): ${r.unmatched.join(', ')}.` : ''}`;
