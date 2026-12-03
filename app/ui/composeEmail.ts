// The Email box on the order page: starting messages from templates, and sending the edited message to the customer.
import { callBackendResult } from './backend';

export interface Draft { to: string | null; subject: string; html: string }
type Result<T> = { ok: true; data: T } | { ok: false; message: string };
type Body = { error?: string } | null;

const MESSAGES: Record<string, string> = {
  staff_not_verified: 'Only signed-in staff can send emails.',
  no_permission: 'You do not have permission to email customers.',
  no_order: 'This order is not in the app yet.',
  unknown_template: 'That template was not found.',
  email_off: 'Customer email is switched off on the backend.',
  no_subject: 'Add a subject.',
  subject_too_long: 'The subject is too long (200 characters at most).',
  no_message: 'Write a message first.',
};
const explain = (status: number, b: (Body & { message?: string }) | null) => (b?.error && MESSAGES[b.error]) || b?.message || `The server answered with status ${status}.`;
const failure = (e: unknown) => ({ ok: false as const, message: e instanceof Error ? e.message : String(e) });

/** The starting message. No template key = a plain greeting. */
export async function loadDraft(orderNumericId: string, templateKey: string | null, fetchFn: typeof fetch = fetch): Promise<Result<Draft>> {
  try {
    const q = templateKey ? `?template=${encodeURIComponent(templateKey)}` : '';
    const res = await callBackendResult(`/api/orders/${orderNumericId}/compose${q}`, undefined, fetchFn);
    const b = res.body as (Partial<Draft> & Body) | null;
    return res.ok && typeof b?.html === 'string' ? { ok: true, data: { to: b.to ?? null, subject: b.subject ?? '', html: b.html } } : { ok: false, message: explain(res.status, b) };
  } catch (e) {
    return failure(e);
  }
}

export interface SentRow { id: string; kind: string; recipient: string | null; status: string; error: string | null }

/** Sends the message. `key` should be new for each message so a double click sends once. */
export async function sendDraft(orderNumericId: string, subject: string, html: string, key: string, fetchFn: typeof fetch = fetch): Promise<Result<SentRow[]>> {
  try {
    const res = await callBackendResult(`/api/orders/${orderNumericId}/compose`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ subject, html, idempotencyKey: key }) }, fetchFn);
    const b = res.body as ({ rows?: SentRow[] } & Body) | null;
    return res.ok && Array.isArray(b?.rows) ? { ok: true, data: b.rows } : { ok: false, message: explain(res.status, b) };
  } catch (e) {
    return failure(e);
  }
}

/** The templates worth offering as a starting message (not the layout, not supplier emails). */
export const composerTemplates = (list: { key: string; name: string }[]) => list.filter((t) => t.key !== 'layout' && !t.key.startsWith('supplier.'));

export async function loadTemplateList(fetchFn: typeof fetch = fetch): Promise<{ key: string; name: string }[]> {
  try {
    const res = await callBackendResult('/api/email-templates', undefined, fetchFn);
    const list = (res.body as { templates?: { key: string; name: string }[] } | null)?.templates;
    return res.ok && Array.isArray(list) ? composerTemplates(list) : [];
  } catch {
    return [];
  }
}
