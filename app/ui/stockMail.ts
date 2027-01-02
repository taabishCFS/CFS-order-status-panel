// The Stock mail page: stock lists that arrive by email. Calls return { ok: false, message } instead of throwing.
import { callBackendResult } from './backend';

export interface Mapping { code: string; onHand: string; status: string; nextDate: string }
export interface MailboxInfo { id: string; address: string; host: string; active: boolean; lastPolledAt: string | null; lastError: string | null }
export type FileState = 'ready' | 'guess' | 'converter' | 'unmatched' | 'used' | 'ignored';
export interface MailFile {
  id: string; supplierId: string | null; supplier: string | null; mailbox: string; fromAddr: string; subject: string; receivedAt: string; filename: string;
  kind: 'csv' | 'xlsx' | 'xls' | 'pdf'; size: number; status: string; note: string | null; usedAt: string | null; usedByName: string | null; state: FileState;
}
export interface MailSupplier { id: string; name: string; brandId: number | null; senders: string; contactEmail: string; subject: string; files: string; mapping: Mapping | null; special: boolean }
export interface BackfillState { running: boolean; startedAt: number; finishedAt: number | null; processed: number; total: number; result: (BackfillResult & { ok?: boolean; message?: string; error?: string }) | null; error: string | null }
export interface FetchSupplier { id: string; name: string; brandId: number | null; frequency: string; hasLogin: boolean; fetchedAt: string | null; triedAt: string | null; note: string | null; now: boolean }
export interface FetchState { on: boolean; suppliers: FetchSupplier[] }
export interface MailState { fetch: FetchState; on: boolean; auto: boolean; autoMax: number | null; backfill: BackfillState | null; words: string; canStoreSecrets: boolean; mailboxes: MailboxInfo[]; files: MailFile[]; suppliers: MailSupplier[] }
export interface OpenedFile {
  file: { id: string; filename: string; supplierId: string | null; supplier: string | null; status: string };
  headers: string[]; sample: Record<string, string>[]; total: number; mapping: Mapping | null; source: 'saved' | 'auto' | 'chosen' | 'none';
  rows: number; skipped: number; problems: string[];
}
export interface PollResult { off?: boolean; mailboxes: { address: string; read?: number; stored?: number; unmatched?: number; error?: string }[] }

type Body = { error?: string; message?: string } | null;
const EXPLAIN: Record<string, string> = {
  staff_not_verified: 'Only a verified staff member can change stock mail.',
  no_permission: 'You do not have permission to change stock mail. Ask a manager.',
};
const explain = (status: number, body: Body): string => (body?.error && (body.message ?? EXPLAIN[body.error])) || `The server answered with status ${status}.`;
const failure = (e: unknown) => ({ ok: false as const, message: e instanceof Error ? e.message : String(e) });
type Result<T> = { ok: true; data: T } | { ok: false; message: string };

export async function loadStockMail(fetchFn: typeof fetch = fetch): Promise<Result<MailState>> {
  try {
    const res = await callBackendResult('/api/stock-mail', undefined, fetchFn);
    const b = res.body as (Partial<MailState> & Body) | null;
    return res.ok && Array.isArray(b?.files) ? { ok: true, data: { fetch: b.fetch ?? { on: false, suppliers: [] }, on: Boolean(b.on), auto: Boolean(b.auto), autoMax: b.autoMax ?? null, backfill: b.backfill ?? null, words: b.words ?? '', canStoreSecrets: Boolean(b.canStoreSecrets), mailboxes: b.mailboxes ?? [], files: b.files, suppliers: b.suppliers ?? [] } } : { ok: false, message: explain(res.status, b) };
  } catch (e) { return failure(e); }
}

const post = async <T,>(payload: unknown, pick: (b: T) => boolean, fetchFn: typeof fetch): Promise<Result<T>> => {
  try {
    const res = await callBackendResult('/api/stock-mail', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) }, fetchFn);
    const b = res.body as (T & Body) | null;
    return res.ok && b && pick(b) ? { ok: true, data: b } : { ok: false, message: explain(res.status, b) };
  } catch (e) { return failure(e); }
};
const done = (b: { ok?: boolean }) => b.ok === true;

/** Only the progress of the earlier-mail search: a small call, so asking often does not trip Shopify's rate limit. */
export async function loadBackfillStatus(fetchFn: typeof fetch = fetch): Promise<Result<BackfillState | null>> {
  try {
    const res = await callBackendResult('/api/stock-mail?status=1', undefined, fetchFn);
    const b = res.body as { backfill?: BackfillState | null } & Body;
    return res.ok && b && 'backfill' in b ? { ok: true, data: b.backfill ?? null } : { ok: false, message: explain(res.status, b) };
  } catch (e) { return failure(e); }
}

export const saveMailSwitch = (on: boolean, fetchFn: typeof fetch = fetch) => post<{ ok: boolean }>({ switch: { on } }, done, fetchFn);
export async function uploadStockFile(supplierId: string, file: File, fetchFn: typeof fetch = fetch) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return post<{ ok: boolean }>({ upload: { supplierId, filename: file.name, base64: btoa(bin) } }, done, fetchFn);
}
export const saveFetchSwitch = (on: boolean, fetchFn: typeof fetch = fetch) => post<{ ok: boolean }>({ fetchSwitch: { on } }, done, fetchFn);
export const requestFetchNow = (supplierId: string, fetchFn: typeof fetch = fetch) => post<{ ok: boolean }>({ fetchNow: supplierId }, done, fetchFn);
export const runAutoNow = (fetchFn: typeof fetch = fetch) => post<{ ok: boolean; off?: boolean; applied: number; held: number; setAside?: number }>({ runAuto: true }, done, fetchFn);
export const saveStockAuto = (auto: { on: boolean; max: number | null }, fetchFn: typeof fetch = fetch) => post<{ ok: boolean }>({ auto }, done, fetchFn);
export const saveStockWords = (words: string, fetchFn: typeof fetch = fetch) => post<{ ok: boolean; words: string }>({ words }, done, fetchFn);
export const addStockMailbox = (address: string, password: string, host: string, fetchFn: typeof fetch = fetch) => post<{ ok: boolean }>({ mailbox: { address, password, host } }, done, fetchFn);
export const removeStockMailbox = (id: string, fetchFn: typeof fetch = fetch) => post<{ ok: boolean }>({ removeMailbox: id }, done, fetchFn);
export const assignMailFile = (fileId: string, supplierId: string, fetchFn: typeof fetch = fetch) => post<{ ok: boolean; moved: number }>({ assign: { fileId, supplierId, addSender: true } }, done, fetchFn);
export const ignoreMailFile = (fileId: string, fetchFn: typeof fetch = fetch) => post<{ ok: boolean }>({ ignore: fileId }, done, fetchFn);
export const saveMailRules = (rules: { supplierId: string; senders?: string; subject?: string; files?: string; special?: boolean; mapping?: Mapping | null }, fetchFn: typeof fetch = fetch) => post<{ ok: boolean }>({ rules }, done, fetchFn);
export const loadOldMappings = (fetchFn: typeof fetch = fetch) => post<{ ok: boolean; mapped: number; special: number }>({ loadOld: true }, done, fetchFn);
export const openMailFile = (fileId: string, mapping?: Mapping, fetchFn: typeof fetch = fetch) => post<OpenedFile>({ open: { fileId, mapping } }, (b) => Array.isArray(b.headers), fetchFn);
export interface BackfillResult { mailboxes: { address: string; found?: number; stored?: number; duplicate?: number; noFile?: number; noMatch?: number; more?: boolean; error?: string }[] }
/** Searches the connected mailboxes for stock lists that arrived in the last `days` days (before stock mail was switched on). */
export const fetchEarlierMail = (days: number, fetchFn: typeof fetch = fetch) => post<{ ok: boolean; started?: boolean; running?: boolean }>({ backfill: { days } }, done, fetchFn);
export const readMailboxesNow = (fetchFn: typeof fetch = fetch) => post<PollResult & { ok: boolean }>({ poll: true }, done, fetchFn);

export const MAP_FIELDS: { key: keyof Mapping; label: string; hint: string }[] = [
  { key: 'code', label: 'Product code', hint: 'The supplier\'s code for the product (matched to the variant code or SKU in Shopify).' },
  { key: 'onHand', label: 'on hand', hint: 'The quantity in stock.' },
  { key: 'status', label: 'inOutStock', hint: 'In stock or out of stock. Leave empty to use the quantity.' },
  { key: 'nextDate', label: 'Next Available Date', hint: 'When more stock is due. Leave empty if the file has none.' },
];
export const STATE_TEXT: Record<FileState, string> = { ready: 'Ready', guess: 'Check sender', converter: 'Needs converter', unmatched: 'Not recognised', used: 'Used', ignored: 'Ignored' };
export const sameMapping = (a: Mapping | null, b: Mapping | null) => !!a && !!b && (Object.keys(a) as (keyof Mapping)[]).every((k) => (a[k] ?? '') === (b[k] ?? ''));
export const bytesText = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
