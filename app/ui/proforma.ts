// Bulk supplier proforma upload: one file linked to many ticked lines or orders, shown in each order's Supplier Invoice Update box.
import { callBackendResult } from './backend';
import { ALLOWED_TYPES, MAX_TOTAL_BYTES, sizeText, typeOf } from './orderNotes';

export interface ProformaLink { id: number; lineId: string | null }
export interface Proforma { id: number; filename: string; size: number; url: string | null; uploadedByName: string; createdAt: string; links: ProformaLink[] }
type Result<T> = { ok: true; data: T } | { ok: false; message: string };
type Body = { error?: string; message?: string } | null;

const MESSAGES: Record<string, string> = {
  staff_not_verified: 'Only signed-in staff can upload proformas.',
  no_permission: 'You do not have permission to work with supplier invoices.',
  bad_type: 'That file type is not supported (PDF, images, Word, Excel, CSV or text).',
  too_big: 'The file is too big: 20 MB at most.',
  no_file: 'The file did not upload. Try again.',
  nothing_picked: 'Tick at least one line or order first.',
  nothing_found: 'None of the ticked lines or orders were found in the app.',
};
const explain = (status: number, b: Body) =>
  (b?.error === 'shopify' && b.message ? `Shopify said: ${b.message}` : '') || (b?.error && MESSAGES[b.error]) || b?.message || `The server answered with status ${status}.`;
const failure = (e: unknown) => ({ ok: false as const, message: e instanceof Error ? e.message : String(e) });
const post = (body: unknown) => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

/** Checks the chosen file before uploading. Returns the problem, or null. */
export function fileProblem(file: { name: string; type: string; size: number }): string | null {
  if (!ALLOWED_TYPES.includes(typeOf(file))) return `${file.name} is not a supported type (PDF, images, Word, Excel, CSV or text).`;
  if (file.size > MAX_TOTAL_BYTES) return `${file.name} is ${sizeText(file.size)}; the limit is 20 MB.`;
  return null;
}

export interface UploadDone { linkedLines: number; linkedOrders: number; skipped: number }

/** Uploads the file to Shopify, then links it to the ticked lines and orders. */
export async function uploadProforma(file: File, targets: { lineIds?: string[]; orderIds?: string[] }, fetchFn: typeof fetch = fetch): Promise<Result<UploadDone>> {
  const problem = fileProblem(file);
  if (problem) return { ok: false, message: problem };
  const mimeType = typeOf(file);
  try {
    const staged = await callBackendResult('/api/proforma', post({ stage: { filename: file.name, mimeType, size: file.size } }), fetchFn);
    const target = (staged.body as { target?: { url: string; resourceUrl: string; parameters: { name: string; value: string }[] } } | null)?.target;
    if (!staged.ok || !target) return { ok: false, message: explain(staged.status, staged.body as Body) };
    const form = new FormData();
    for (const p of target.parameters) form.append(p.name, p.value);
    form.append('file', file);
    const up = await fetchFn(target.url, { method: 'POST', body: form });
    if (!up.ok) return { ok: false, message: `${file.name} could not be uploaded (status ${up.status}). Try again.` };
    const res = await callBackendResult('/api/proforma', post({ add: { file: { resourceUrl: target.resourceUrl, filename: file.name, mimeType, size: file.size }, lineIds: targets.lineIds ?? [], orderIds: targets.orderIds ?? [] } }), fetchFn);
    const b = res.body as ({ linkedLines?: number; linkedOrders?: number; skipped?: number } & Body) | null;
    return res.ok ? { ok: true, data: { linkedLines: b?.linkedLines ?? 0, linkedOrders: b?.linkedOrders ?? 0, skipped: b?.skipped ?? 0 } } : { ok: false, message: explain(res.status, b) };
  } catch (e) {
    return failure(e);
  }
}

export async function loadProformas(orderNumericId: string, fetchFn: typeof fetch = fetch): Promise<Result<Proforma[]>> {
  try {
    const res = await callBackendResult(`/api/orders/${orderNumericId}/proforma`, undefined, fetchFn);
    const b = res.body as ({ proformas?: Proforma[] } & Body) | null;
    return res.ok && Array.isArray(b?.proformas) ? { ok: true, data: b.proformas } : { ok: false, message: explain(res.status, b) };
  } catch (e) {
    return failure(e);
  }
}

export async function unlinkProforma(orderNumericId: string, linkId: number, fetchFn: typeof fetch = fetch): Promise<Result<true>> {
  try {
    const res = await callBackendResult(`/api/orders/${orderNumericId}/proforma`, post({ unlink: linkId }), fetchFn);
    return res.ok ? { ok: true, data: true } : { ok: false, message: explain(res.status, res.body as Body) };
  } catch (e) {
    return failure(e);
  }
}

/** "3 lines on 2 orders" style summary for the result message. */
export const doneText = (d: UploadDone, filename: string): string => {
  const parts = [d.linkedLines ? `${d.linkedLines} line${d.linkedLines === 1 ? '' : 's'}` : '', d.linkedOrders ? `${d.linkedOrders} order${d.linkedOrders === 1 ? '' : 's'}` : ''].filter(Boolean).join(' and ');
  return `${filename} linked to ${parts}.${d.skipped ? ` ${d.skipped} not found in the app and skipped.` : ''}`;
};
