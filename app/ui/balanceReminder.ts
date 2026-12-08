// The balance reminder button on the order page: send "Gentle Reminder: Balance Payment" to the customer now.
import { callBackendResult } from './backend';

type Body = { error?: string; message?: string; queued?: number; payLink?: boolean } | null;
const MESSAGES: Record<string, string> = {
  staff_not_verified: 'Only signed-in staff can send this.',
  no_permission: 'You do not have permission to email customers.',
  no_order: 'This order is not in the app yet.',
  no_balance: 'This order has no balance to pay.',
  no_customer_email: 'This order has no customer email address.',
  email_off: 'Email is switched off on the backend, so nothing was sent.',
  no_from_address: 'The sending address is not set on the backend (MAIL_FROM_ADDRESS).',
};
export const explain = (status: number, b: Body): string => (b?.error && MESSAGES[b.error]) || b?.message || `The server answered with status ${status}.`;

export async function sendBalanceReminder(orderNumericId: string, fetchFn: typeof fetch = fetch): Promise<{ ok: true; payLink: boolean } | { ok: false; message: string }> {
  try {
    const res = await callBackendResult(`/api/orders/${orderNumericId}/balance-reminder`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }, fetchFn);
    const b = res.body as Body;
    return res.ok && b && !b.error ? { ok: true, payLink: Boolean(b.payLink) } : { ok: false, message: explain(res.status, b) };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : String(e) };
  }
}
