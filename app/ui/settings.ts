// App-wide settings: today the dollar-to-pound rate used for container costs.
import { callBackendResult } from './backend';

const failure = (e: unknown) => ({ ok: false as const, message: e instanceof Error ? e.message : String(e) });
type Body = { dollarRate?: number; error?: string; message?: string } | null;
const explain = (status: number, body: Body): string => (body?.error === 'no_permission' || body?.error === 'bad_request') && body.message
  ? body.message
  : body?.error === 'staff_not_verified' ? 'Only a verified staff member can change settings.' : `The server answered with status ${status}.`;

export async function loadDollarRate(fetchFn: typeof fetch = fetch): Promise<{ ok: true; rate: number } | { ok: false; message: string }> {
  try {
    const res = await callBackendResult('/api/settings', undefined, fetchFn);
    const body = res.body as Body;
    return res.ok && typeof body?.dollarRate === 'number' ? { ok: true, rate: body.dollarRate } : { ok: false, message: explain(res.status, body) };
  } catch (e) {
    return failure(e);
  }
}

export async function saveDollarRate(text: string, fetchFn: typeof fetch = fetch): Promise<{ ok: true; rate: number } | { ok: false; message: string }> {
  try {
    const res = await callBackendResult('/api/settings', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ dollarRate: text }) }, fetchFn);
    const body = res.body as Body;
    return res.ok && typeof body?.dollarRate === 'number' ? { ok: true, rate: body.dollarRate } : { ok: false, message: explain(res.status, body) };
  } catch (e) {
    return failure(e);
  }
}

/** One pound costs this many dollars: "£1 = $1.3". */
export const rateText = (rate: number): string => `£1 = $${rate}`;
