// Supplier emails (Supplier master page): the switch, the wait before an unanswered reminder is flagged, the admin addresses, the wording and the latest sends.
import { callBackendResult } from './backend';

export interface EmailTexts { reminderSubject: string; reminderBody: string; missingSubject: string; missingBody: string }
export interface EmailSend { id: string; supplier: string; kind: string; recipient: string; sentAt: string; flagged: boolean }
export interface EmailSettings { on: boolean; flagDays: number; adminTo: string[]; texts: EmailTexts; recent: EmailSend[] }
type Result<T> = { ok: true; data: T } | { ok: false; message: string };
type Body = { error?: string; message?: string } & Record<string, unknown>;
const explain = (status: number, b: Body | null) => (b?.error && (b.message ?? b.error)) || `The server answered with status ${status}.`;
const failure = (e: unknown) => ({ ok: false as const, message: e instanceof Error ? e.message : String(e) });

export async function loadEmailSettings(fetchFn: typeof fetch = fetch): Promise<Result<EmailSettings>> {
  try {
    const res = await callBackendResult('/api/supplier-master?emails=1', undefined, fetchFn);
    const b = res.body as (Partial<EmailSettings> & Body) | null;
    return res.ok && b && typeof b.on === 'boolean' && b.texts ? { ok: true, data: { on: b.on, flagDays: b.flagDays ?? 30, adminTo: b.adminTo ?? [], texts: b.texts, recent: b.recent ?? [] } } : { ok: false, message: explain(res.status, b) };
  } catch (e) { return failure(e); }
}

export async function saveEmailSettings(emails: { on?: boolean; flagDays?: number | string; adminTo?: string; texts?: Partial<EmailTexts> }, fetchFn: typeof fetch = fetch): Promise<Result<true>> {
  try {
    const res = await callBackendResult('/api/supplier-master', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ emails }) }, fetchFn);
    const b = res.body as Body | null;
    return res.ok && b?.ok ? { ok: true, data: true } : { ok: false, message: explain(res.status, b) };
  } catch (e) { return failure(e); }
}
