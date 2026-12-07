// Review Eligible on the order page: read the flag, set it (Yes also sends the Trustpilot invitation once).
import { callBackendResult } from './backend';

export interface Review { eligible: boolean; requestSent: boolean; sentAt: string | null; updatedByName: string | null }
type Result<T> = { ok: true; data: T } | { ok: false; message: string };
type Body = { error?: string; message?: string } | null;

const MESSAGES: Record<string, string> = {
  staff_not_verified: 'Only signed-in staff can change this.',
  no_permission: 'You do not have permission to email customers.',
  no_order: 'This order is not in the app yet.',
  unknown_template: 'The Trustpilot invitation could not be built.',
  email_off: 'Email is switched off on the backend, so the Trustpilot invitation was not sent.',
};
const explain = (status: number, b: Body) => (b?.error && MESSAGES[b.error]) || b?.message || `The server answered with status ${status}.`;
const failure = (e: unknown) => ({ ok: false as const, message: e instanceof Error ? e.message : String(e) });

export async function loadReview(orderNumericId: string, fetchFn: typeof fetch = fetch): Promise<Result<Review>> {
  try {
    const res = await callBackendResult(`/api/orders/${orderNumericId}/review`, undefined, fetchFn);
    const b = res.body as ({ review?: Review } & Body) | null;
    return res.ok && b?.review ? { ok: true, data: b.review } : { ok: false, message: explain(res.status, b) };
  } catch (e) {
    return failure(e);
  }
}

export async function saveReview(orderNumericId: string, eligible: boolean, fetchFn: typeof fetch = fetch): Promise<Result<{ review: Review; note: string | null }>> {
  try {
    const res = await callBackendResult(`/api/orders/${orderNumericId}/review`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ eligible }) }, fetchFn);
    const b = res.body as ({ review?: Review; note?: string | null } & Body) | null;
    return res.ok && b?.review ? { ok: true, data: { review: b.review, note: b.note ?? null } } : { ok: false, message: explain(res.status, b) };
  } catch (e) {
    return failure(e);
  }
}
