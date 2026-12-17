// The customer service, deliveries and accounts address of each brand (Settings page).
import { callBackendResult } from './backend';

export type BrandField = 'serviceEmail' | 'deliveriesEmail' | 'accountsEmail' | 'phone' | 'fromName' | 'deliveriesFromName' | 'logoUrl';
export type BrandEmails = { code: string; name: string; serviceEmail: string; deliveriesEmail: string; accountsEmail: string; phone: string; fromName: string; deliveriesFromName: string; logoUrl: string };
type Body = { sites?: BrandEmails[]; address?: string; error?: string; message?: string } | null;

const failure = (e: unknown) => ({ ok: false as const, message: e instanceof Error ? e.message : String(e) });
const explain = (status: number, body: Body): string => (body?.error === 'no_permission' || body?.error === 'bad_request') && body.message
  ? body.message
  : body?.error === 'staff_not_verified' ? 'Only a verified staff member can change settings.' : `The server answered with status ${status}.`;

export async function loadBrandEmails(fetchFn: typeof fetch = fetch): Promise<{ ok: true; sites: BrandEmails[] } | { ok: false; message: string }> {
  try {
    const res = await callBackendResult('/api/brand-emails', undefined, fetchFn);
    const b = res.body as Body;
    return res.ok && Array.isArray(b?.sites) ? { ok: true, sites: b.sites } : { ok: false, message: explain(res.status, b) };
  } catch (e) {
    return failure(e);
  }
}

export async function saveBrandEmail(code: string, field: BrandField, address: string, fetchFn: typeof fetch = fetch): Promise<{ ok: true; address: string } | { ok: false; message: string }> {
  try {
    const res = await callBackendResult('/api/brand-emails', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code, field, address }) }, fetchFn);
    const b = res.body as Body;
    return res.ok && typeof b?.address === 'string' ? { ok: true, address: b.address } : { ok: false, message: explain(res.status, b) };
  } catch (e) {
    return failure(e);
  }
}
