// The payment method names that mean "paid at the shop counter" (Settings page).
import { callBackendResult } from './backend';

type Body = { names?: string[]; error?: string; message?: string } | null;
const explain = (status: number, body: Body): string => (body?.error === 'no_permission' || body?.error === 'bad_request') && body.message
  ? body.message
  : body?.error === 'staff_not_verified' ? 'Only a verified staff member can change settings.' : `The server answered with status ${status}.`;
const failure = (e: unknown) => ({ ok: false as const, message: e instanceof Error ? e.message : String(e) });

export async function loadStorePaymentNames(fetchFn: typeof fetch = fetch): Promise<{ ok: true; names: string[] } | { ok: false; message: string }> {
  try {
    const res = await callBackendResult('/api/store-payments', undefined, fetchFn);
    const b = res.body as Body;
    return res.ok && Array.isArray(b?.names) ? { ok: true, names: b.names } : { ok: false, message: explain(res.status, b) };
  } catch (e) { return failure(e); }
}

export async function saveStorePaymentNames(names: string[], fetchFn: typeof fetch = fetch): Promise<{ ok: true; names: string[] } | { ok: false; message: string }> {
  try {
    const res = await callBackendResult('/api/store-payments', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ names }) }, fetchFn);
    const b = res.body as Body;
    return res.ok && Array.isArray(b?.names) ? { ok: true, names: b.names } : { ok: false, message: explain(res.status, b) };
  } catch (e) { return failure(e); }
}
