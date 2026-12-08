// The Trustpilot invitation address of each brand (Settings page).
import { callBackendResult } from './backend';

export type SiteAddress = { code: string; name: string; address: string };
type Body = { sites?: SiteAddress[]; address?: string; error?: string; message?: string } | null;

const failure = (e: unknown) => ({ ok: false as const, message: e instanceof Error ? e.message : String(e) });
const explain = (status: number, body: Body): string => (body?.error === 'no_permission' || body?.error === 'bad_request') && body.message
  ? body.message
  : body?.error === 'staff_not_verified' ? 'Only a verified staff member can change settings.' : `The server answered with status ${status}.`;

export async function loadTrustpilotAddresses(fetchFn: typeof fetch = fetch): Promise<{ ok: true; sites: SiteAddress[] } | { ok: false; message: string }> {
  try {
    const res = await callBackendResult('/api/trustpilot-addresses', undefined, fetchFn);
    const body = res.body as Body;
    return res.ok && Array.isArray(body?.sites) ? { ok: true, sites: body.sites } : { ok: false, message: explain(res.status, body) };
  } catch (e) {
    return failure(e);
  }
}

export async function saveTrustpilotAddress(code: string, address: string, fetchFn: typeof fetch = fetch): Promise<{ ok: true; address: string } | { ok: false; message: string }> {
  try {
    const res = await callBackendResult('/api/trustpilot-addresses', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code, address }) }, fetchFn);
    const body = res.body as Body;
    return res.ok && typeof body?.address === 'string' ? { ok: true, address: body.address } : { ok: false, message: explain(res.status, body) };
  } catch (e) {
    return failure(e);
  }
}
