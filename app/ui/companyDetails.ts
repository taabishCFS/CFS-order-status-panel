// The company details printed on documents (Settings page).
import { callBackendResult } from './backend';

export type Company = { legalName: string; address: string; companyNo: string; vatNo: string };
type Body = { company?: Company; error?: string; message?: string } | null;

const explain = (status: number, body: Body): string => (body?.error === 'no_permission' || body?.error === 'bad_request') && body.message
  ? body.message
  : body?.error === 'staff_not_verified' ? 'Only a verified staff member can change settings.' : `The server answered with status ${status}.`;
const failure = (e: unknown) => ({ ok: false as const, message: e instanceof Error ? e.message : String(e) });

export async function loadCompany(fetchFn: typeof fetch = fetch): Promise<{ ok: true; company: Company } | { ok: false; message: string }> {
  try {
    const res = await callBackendResult('/api/company-details', undefined, fetchFn);
    const b = res.body as Body;
    return res.ok && b?.company ? { ok: true, company: b.company } : { ok: false, message: explain(res.status, b) };
  } catch (e) { return failure(e); }
}

export async function saveCompany(company: Company, fetchFn: typeof fetch = fetch): Promise<{ ok: true; company: Company } | { ok: false; message: string }> {
  try {
    const res = await callBackendResult('/api/company-details', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(company) }, fetchFn);
    const b = res.body as Body;
    return res.ok && b?.company ? { ok: true, company: b.company } : { ok: false, message: explain(res.status, b) };
  } catch (e) { return failure(e); }
}
