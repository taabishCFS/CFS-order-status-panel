// The addresses for the daily container alert and the balance reminder copy (Settings page).
import { callBackendResult } from './backend';

export type NotifyKey = 'containerAlertTo' | 'balanceCopyTo' | 'supplierTestTo';
export type NotifyEmails = Record<NotifyKey, string[]>;
type Body = ({ list?: string[] } & Partial<NotifyEmails> & { error?: string; message?: string }) | null;

const failure = (e: unknown) => ({ ok: false as const, message: e instanceof Error ? e.message : String(e) });
const explain = (status: number, body: Body): string => (body?.error === 'no_permission' || body?.error === 'bad_request') && body.message
  ? body.message
  : body?.error === 'staff_not_verified' ? 'Only a verified staff member can change settings.' : `The server answered with status ${status}.`;

export async function loadNotifyEmails(fetchFn: typeof fetch = fetch): Promise<{ ok: true; emails: NotifyEmails } | { ok: false; message: string }> {
  try {
    const res = await callBackendResult('/api/notify-emails', undefined, fetchFn);
    const b = res.body as Body;
    return res.ok && Array.isArray(b?.containerAlertTo) && Array.isArray(b?.balanceCopyTo) ? { ok: true, emails: { containerAlertTo: b.containerAlertTo, balanceCopyTo: b.balanceCopyTo, supplierTestTo: Array.isArray(b.supplierTestTo) ? b.supplierTestTo : [] } } : { ok: false, message: explain(res.status, b) };
  } catch (e) {
    return failure(e);
  }
}

export async function saveNotifyEmails(key: NotifyKey, text: string, fetchFn: typeof fetch = fetch): Promise<{ ok: true; list: string[] } | { ok: false; message: string }> {
  try {
    const res = await callBackendResult('/api/notify-emails', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key, text }) }, fetchFn);
    const b = res.body as Body;
    return res.ok && Array.isArray(b?.list) ? { ok: true, list: b.list } : { ok: false, message: explain(res.status, b) };
  } catch (e) {
    return failure(e);
  }
}
