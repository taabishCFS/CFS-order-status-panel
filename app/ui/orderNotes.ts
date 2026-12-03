// Internal notes on an order, with files: the order page's Internal Notes box. Every call returns { ok: false, message } instead of throwing.
import { callBackendResult } from './backend';

export interface NoteFile { id: number; filename: string; mimeType: string; size: number; url: string | null }
export interface OrderNote { id: number; text: string; authorName: string; createdAt: string; files: NoteFile[] }

export const NOTE_MAX = 5000;
export const MAX_FILES = 10;
export const MAX_TOTAL_BYTES = 20 * 1024 * 1024;
export const ALLOWED_TYPES = [
  'image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/heic',
  'application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/csv', 'text/plain', 'video/mp4', 'video/quicktime',
];
// Some browsers give no type for CSV, Word and Excel files, so the ending of the name decides then.
const BY_EXTENSION: Record<string, string> = {
  csv: 'text/csv', txt: 'text/plain', pdf: 'application/pdf', doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', mp4: 'video/mp4', mov: 'video/quicktime', heic: 'image/heic',
};
export const typeOf = (f: { name: string; type: string }): string => f.type || BY_EXTENSION[f.name.split('.').pop()?.toLowerCase() ?? ''] || '';

export const sizeText = (bytes: number): string => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

/** Adds the new files to the ones already chosen, skipping repeats. `problem` says what was refused (unsupported type, more than 10 files, over 20 MB). */
export function addFiles(current: File[], incoming: File[]): { files: File[]; problem: string | null } {
  let files = [...current];
  const problems: string[] = [];
  for (const f of incoming) {
    if (files.some((x) => x.name === f.name && x.size === f.size)) continue;
    if (!ALLOWED_TYPES.includes(typeOf(f))) { problems.push(`${f.name} is not a supported type`); continue; }
    if (files.length >= MAX_FILES) { problems.push(`only ${MAX_FILES} files can be attached`); break; }
    if (files.reduce((n, x) => n + x.size, 0) + f.size > MAX_TOTAL_BYTES) { problems.push(`${f.name} would take the files over 20 MB`); continue; }
    files = [...files, f];
  }
  return { files, problem: problems.length ? `Not added: ${[...new Set(problems)].join('; ')}.` : null };
}

type Result<T> = { ok: true; data: T } | { ok: false; message: string };
type Body = { error?: string; message?: string } | null;
const MESSAGES: Record<string, string> = {
  staff_not_verified: 'Only signed-in staff can add notes.',
  bad_type: 'That file type is not supported (images, PDF, Word, Excel, CSV, text, MP4 or MOV).',
  too_big: 'The files are too big: 20 MB in total.',
  too_long: `A note can be up to ${NOTE_MAX} characters.`,
  too_many_files: `Attach up to ${MAX_FILES} files.`,
  no_file: 'A file did not upload. Try again.',
  empty: 'Write a note or attach a file.',
};
const explain = (status: number, b: Body) =>
  (b?.error === 'shopify' && b.message ? `Shopify said: ${b.message}` : '') || (b?.error && MESSAGES[b.error]) || b?.message || `The server answered with status ${status}.`;
const failure = (e: unknown) => ({ ok: false as const, message: e instanceof Error ? e.message : String(e) });
const post = (body: unknown) => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

export async function loadNotes(orderNumericId: string, fetchFn: typeof fetch = fetch): Promise<Result<OrderNote[]>> {
  try {
    const res = await callBackendResult(`/api/orders/${orderNumericId}/notes`, undefined, fetchFn);
    const b = res.body as ({ notes?: OrderNote[] } & Body) | null;
    return res.ok && Array.isArray(b?.notes) ? { ok: true, data: b.notes } : { ok: false, message: explain(res.status, b) };
  } catch (e) {
    return failure(e);
  }
}

/** Uploads each file to Shopify, then saves the note with them. */
export async function addNote(orderNumericId: string, text: string, files: File[], fetchFn: typeof fetch = fetch): Promise<Result<OrderNote>> {
  const path = `/api/orders/${orderNumericId}/notes`;
  const uploaded: { resourceUrl: string; filename: string; mimeType: string; size: number }[] = [];
  try {
    for (const file of files) {
      const mimeType = typeOf(file);
      const staged = await callBackendResult(path, post({ stage: { filename: file.name, mimeType, size: file.size } }), fetchFn);
      const target = (staged.body as { target?: { url: string; resourceUrl: string; parameters: { name: string; value: string }[] } } | null)?.target;
      if (!staged.ok || !target) return { ok: false, message: explain(staged.status, staged.body as Body) };
      const form = new FormData();
      for (const p of target.parameters) form.append(p.name, p.value);
      form.append('file', file);
      const up = await fetchFn(target.url, { method: 'POST', body: form });
      if (!up.ok) return { ok: false, message: `${file.name} could not be uploaded (status ${up.status}). Try again.` };
      uploaded.push({ resourceUrl: target.resourceUrl, filename: file.name, mimeType, size: file.size });
    }
    const res = await callBackendResult(path, post({ add: { text, files: uploaded } }), fetchFn);
    const b = res.body as ({ note?: OrderNote } & Body) | null;
    return res.ok && b?.note ? { ok: true, data: b.note } : { ok: false, message: explain(res.status, b) };
  } catch (e) {
    return failure(e);
  }
}

/** Initials for the round badge: "Taabish Shaikh" -> "TS". */
export const initials = (name: string): string => name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('') || '?';

/** "03 Dec 2026 · 8:44 am" */
export function noteWhen(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const date = d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  const time = d.toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true }).replace(' ', ' ').toLowerCase();
  return `${date} · ${time}`;
}

/** Splits note text into plain and link parts so web addresses can be clickable. */
export function linkParts(text: string): { text: string; href?: string }[] {
  const out: { text: string; href?: string }[] = [];
  let last = 0;
  for (const m of text.matchAll(/https?:\/\/[^\s<>"']+/g)) {
    const at = m.index ?? 0;
    if (at > last) out.push({ text: text.slice(last, at) });
    out.push({ text: m[0], href: m[0] });
    last = at + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}
