// The supplier master list: stock source and frequency, and the price and data last-updated dates (Supplier master page).
// Every call returns { ok: false, message } instead of throwing.
import { callBackendResult } from './backend';
import { MAX_IMPORT_BYTES, splitCsv } from './brandTermsImport';

export { MAX_IMPORT_BYTES };
export const MAX_ROWS = 2000;

export const SOURCES: Record<string, string> = { email: 'Email', online: 'Online', none: 'None' };
export const FORMATS = ['Stock List', 'Scrape'];
export const FREQUENCIES: Record<string, string> = { daily: 'Daily', three_weekly: '3 times a week', weekly: 'Weekly', none: 'None' };

export type DueState = 'none' | 'ok' | 'soon' | 'overdue';
export interface Due { due: string | null; daysSince: number | null; daysToDue: number | null; state: DueState }
export interface MasterRow {
  id: string; brandId: number | null; name: string; vendor: string; deliveryTime: string; website: string; comments: string;
  stockSource: string; stockFrequency: string; active: boolean;
  stockFormat: string; account: string; delivery: string; paymentTerms: string; creditLimit: string; supplierEmail: string; address: string; contactNo: string;
  sdPercent: string; markup: string; loginHost: string; inStockWeeks: string; loginUser: string; hasPassword: boolean; loginPassword?: string;
  priceDate: string; priceNote: string; dataDate: string; dataNote: string; price: Due; data: Due;
}
export interface MasterList { rows: MasterRow[]; months: number; vendors: string[]; canSaveLogins: boolean }
export interface SheetRow {
  line: number; name: string; brandId?: string; deliveryTime?: string; priceLast?: string; dataLast?: string; frequency?: string; source?: string; format?: string;
  account?: string; delivery?: string; paymentTerms?: string; creditLimit?: string; website?: string; supplierEmail?: string; address?: string; contactNo?: string;
  loginUser?: string; loginPassword?: string; loginHost?: string; inStockWeeks?: string; comments?: string; sdPercent?: string; markup?: string
}
export interface ImportResult { saved: number; created: number; unchanged: number; linked: number; loginsSkipped?: number; rejected: { line: number | null; reason: string }[]; rejectedCount: number }
export interface LogEntry { kind: 'price' | 'data'; oldDate: string | null; newDate: string | null; oldNote: string | null; newNote: string | null; by: string | null; at: string }

type Body = { error?: string; message?: string } | null;
const EXPLAIN: Record<string, string> = {
  staff_not_verified: 'Only a verified staff member can change suppliers.',
  no_permission: 'You do not have permission to change suppliers. Ask a manager.',
  no_key: 'Logins cannot be saved until MAIL_TOKEN_KEY is set on the server.',
  too_many_rows: `Please import at most ${MAX_ROWS} suppliers at a time.`,
};
const explain = (status: number, body: Body): string => (body?.error && (body.message ?? EXPLAIN[body.error])) || `The server answered with status ${status}.`;
const failure = (e: unknown) => ({ ok: false as const, message: e instanceof Error ? e.message : String(e) });
type Result<T> = { ok: true; data: T } | { ok: false; message: string };

export async function loadMaster(fetchFn: typeof fetch = fetch): Promise<Result<MasterList>> {
  try {
    const res = await callBackendResult('/api/supplier-master', undefined, fetchFn);
    const b = res.body as (Partial<MasterList> & Body) | null;
    return res.ok && Array.isArray(b?.rows) ? { ok: true, data: { rows: b.rows, months: b.months ?? 4, vendors: b.vendors ?? [], canSaveLogins: Boolean(b.canSaveLogins) } } : { ok: false, message: explain(res.status, b) };
  } catch (e) { return failure(e); }
}

const post = async <T,>(payload: unknown, pick: (b: T) => boolean, fetchFn: typeof fetch): Promise<Result<T>> => {
  try {
    const res = await callBackendResult('/api/supplier-master', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) }, fetchFn);
    const b = res.body as (T & Body) | null;
    return res.ok && b && pick(b) ? { ok: true, data: b } : { ok: false, message: explain(res.status, b) };
  } catch (e) { return failure(e); }
};

export const saveSupplierMaster = (row: Partial<Omit<MasterRow, 'brandId'>> & { name: string; brandId?: string | number | null }, fetchFn: typeof fetch = fetch) =>
  post<{ row: MasterRow }>({ save: row }, (b) => Boolean(b.row), fetchFn);
export const importMasterSheet = (rows: SheetRow[], fetchFn: typeof fetch = fetch) =>
  post<ImportResult>({ rows }, (b) => typeof b.saved === 'number', fetchFn);
export const saveReminderGap = (months: number, fetchFn: typeof fetch = fetch) =>
  post<{ months: number }>({ months }, (b) => typeof b.months === 'number', fetchFn);

export async function loadDateLog(id: string, fetchFn: typeof fetch = fetch): Promise<Result<LogEntry[]>> {
  try {
    const res = await callBackendResult(`/api/supplier-master?log=${encodeURIComponent(id)}`, undefined, fetchFn);
    const b = res.body as ({ log?: LogEntry[] } & Body) | null;
    return res.ok && Array.isArray(b?.log) ? { ok: true, data: b.log } : { ok: false, message: explain(res.status, b) };
  } catch (e) { return failure(e); }
}

const clean = (h: string) => h.trim().toLowerCase().replace(/[^a-z]/g, '');
// The columns of the master sheet, in the sheet's order. The heading text is what the CSV export writes.
export const MASTER_COLUMNS: { key: keyof SheetRow | 'loginUser' | 'loginPassword'; heading: string; aliases: string[] }[] = [
  { key: 'brandId', heading: 'Brand ID', aliases: ['brandid', 'id'] },
  { key: 'name', heading: 'Brand Name', aliases: ['brandname', 'brand', 'supplier', 'suppliername'] },
  { key: 'deliveryTime', heading: 'Delivery Time', aliases: ['deliverytime', 'leadtime'] },
  { key: 'priceLast', heading: 'Price Last Update', aliases: ['pricelastupdate', 'pricelastupdated'] },
  { key: 'dataLast', heading: 'Data Last Update', aliases: ['datalastupdate', 'datalastupdated'] },
  { key: 'frequency', heading: 'Stock Frequency', aliases: ['stockfrequency', 'frequency'] },
  { key: 'source', heading: 'Stock Sources', aliases: ['stocksources', 'stocksource'] },
  { key: 'format', heading: 'Stock Format', aliases: ['stockformat'] },
  { key: 'account', heading: 'Account', aliases: ['account'] },
  { key: 'delivery', heading: 'Delivery', aliases: ['delivery'] },
  { key: 'paymentTerms', heading: 'paymentTerms', aliases: ['paymentterms'] },
  { key: 'creditLimit', heading: 'CreditLimit', aliases: ['creditlimit'] },
  { key: 'website', heading: 'Brand Website', aliases: ['brandwebsite', 'website'] },
  { key: 'supplierEmail', heading: 'Supplier Email ID', aliases: ['supplieremailid', 'supplieremail'] },
  { key: 'address', heading: 'Address', aliases: ['address'] },
  { key: 'contactNo', heading: 'Contact No', aliases: ['contactno', 'contactnumber'] },
  { key: 'loginUser', heading: 'User Name', aliases: ['username'] },
  { key: 'loginPassword', heading: 'Password', aliases: ['password'] },
  { key: 'comments', heading: 'Comments', aliases: ['comments', 'comment'] },
  { key: 'sdPercent', heading: 'SD %', aliases: ['sd'] },
  { key: 'markup', heading: 'Markup', aliases: ['markup'] },
  // Added after the master sheet's own columns, so an old sheet still imports and the leading columns keep their order.
  { key: 'loginHost', heading: 'FTP Host', aliases: ['ftphost', 'loginhost'] },
  { key: 'inStockWeeks', heading: 'In Stock Up To (Weeks)', aliases: ['instockupto', 'instockuptoweeks', 'instockweeks'] },
];

/** The master sheet saved as CSV. The first row must have a Brand Name heading; the other columns are optional. User Name and Password are saved encrypted. */
export function parseMasterCsv(text: string): { ok: true; rows: SheetRow[] } | { ok: false; message: string } {
  const all = splitCsv(text);
  const header = (all[0] ?? []).map(clean);
  const at = (c: (typeof MASTER_COLUMNS)[number]) => header.findIndex((h) => c.aliases.includes(h));
  const nameCol = MASTER_COLUMNS.find((c) => c.key === 'name')!;
  if (at(nameCol) < 0) return { ok: false, message: 'The first row must have a Brand Name heading. Save the master sheet ("CFS Online" tab) as CSV and try again.' };
  const cols = MASTER_COLUMNS.map((c) => ({ key: c.key, index: at(c) }));
  const rows: SheetRow[] = [];
  all.slice(1).forEach((cells, i) => {
    if (cells.every((c) => c.trim() === '')) return;
    const row: Record<string, string | number> = { line: i + 2 };
    for (const c of cols) if (c.index >= 0) row[c.key] = (cells[c.index] ?? '').trim();
    rows.push(row as unknown as SheetRow);
  });
  if (rows.length === 0) return { ok: false, message: 'The file has no suppliers in it.' };
  if (rows.length > MAX_ROWS) return { ok: false, message: `The file has ${rows.length} suppliers. Please import at most ${MAX_ROWS} at a time.` };
  return { ok: true, rows };
}

export function importSummary(r: ImportResult): string {
  const parts = [`${r.saved} suppliers saved`];
  if (r.created) parts.push(`${r.created} new`);
  if (r.linked) parts.push(`${r.linked} linked to a Shopify brand`);
  if (r.unchanged) parts.push(`${r.unchanged} left as they were`);
  if (r.rejectedCount) parts.push(`${r.rejectedCount} skipped`);
  if (r.loginsSkipped) parts.push(`${r.loginsSkipped} logins not saved (MAIL_TOKEN_KEY is not set)`);
  return `Import finished: ${parts.join(', ')}.`;
}

export type ReportKind = 'price' | 'data';
const cell = (v: string | number | null) => { const s = v === null ? '' : String(v); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const STATE_TEXT: Record<DueState, string> = { none: 'No date', ok: 'OK', soon: 'Due soon', overdue: 'Overdue' };
export const stateText = (s: DueState) => STATE_TEXT[s];

/** A row's report values for price or data. */
export function reportFields(r: MasterRow, kind: ReportKind) {
  const date = kind === 'price' ? r.priceDate : r.dataDate;
  const note = kind === 'price' ? r.priceNote : r.dataNote;
  return { date, note, due: kind === 'price' ? r.price : r.data };
}

/** Rows for one report: oldest first, suppliers with no date last. */
export function reportRows(rows: MasterRow[], kind: ReportKind): MasterRow[] {
  const key = (r: MasterRow) => reportFields(r, kind).date || '9999-99-99';
  return [...rows].sort((a, b) => key(a).localeCompare(key(b)) || a.name.localeCompare(b.name));
}

/** The price or data report as CSV text. */
export function reportCsv(rows: MasterRow[], kind: ReportKind): string {
  const head = ['Brand ID', 'Brand Name', 'Stock Source', 'Stock Frequency', kind === 'price' ? 'Price Last Update' : 'Data Last Update', 'Note', 'Days Since', 'Next Request Due', 'Status'];
  const body = reportRows(rows, kind).map((r) => {
    const f = reportFields(r, kind);
    return [r.brandId, r.name, SOURCES[r.stockSource] ?? r.stockSource, FREQUENCIES[r.stockFrequency] ?? r.stockFrequency, f.date, f.note, f.due.daysSince, f.due.due, stateText(f.due.state)];
  });
  return `﻿${[head, ...body].map((l) => l.map(cell).join(',')).join('\r\n')}\r\n`;
}

const FREQ_SHEET: Record<string, string> = { daily: 'Daily', three_weekly: '3 Times a Week', weekly: 'Weekly', none: '' };
const lastUpdate = (date: string, note: string) => date || note;

/**
 * The master as CSV, with the columns and headings of the master sheet, so it can be imported again. What is on the page is exported, so save the changes
 * first. The Password column is left empty on purpose: passwords are stored encrypted and never written to a file.
 */
export function masterCsv(rows: MasterRow[]): string {
  const head = MASTER_COLUMNS.map((c) => c.heading);
  const value = (r: MasterRow, key: string): string | number | null => {
    switch (key) {
      case 'brandId': return r.brandId;
      case 'name': return r.name;
      case 'priceLast': return lastUpdate(r.priceDate, r.priceNote);
      case 'dataLast': return lastUpdate(r.dataDate, r.dataNote);
      case 'frequency': return FREQ_SHEET[r.stockFrequency] ?? '';
      case 'source': return r.stockSource === 'none' ? '' : SOURCES[r.stockSource] ?? r.stockSource;
      case 'format': return r.stockFormat;
      case 'loginPassword': return '';
      default: return (r as unknown as Record<string, string>)[key] ?? '';
    }
  };
  const body = rows.filter((r) => r.active).map((r) => MASTER_COLUMNS.map((c) => value(r, c.key as string)));
  return `\uFEFF${[head, ...body].map((l) => l.map(cell).join(',')).join('\r\n')}\r\n`;
}

export interface HistoryRow { brandId: number | null; name: string; kind: string; oldDate: string | null; newDate: string | null; oldNote: string | null; newNote: string | null; by: string | null; at: string }
export async function loadHistory(fetchFn: typeof fetch = fetch): Promise<Result<HistoryRow[]>> {
  try {
    const res = await callBackendResult('/api/supplier-master?history=1', undefined, fetchFn);
    const b = res.body as ({ history?: HistoryRow[] } & Body) | null;
    return res.ok && Array.isArray(b?.history) ? { ok: true, data: b.history } : { ok: false, message: explain(res.status, b) };
  } catch (e) { return failure(e); }
}
/** Every price and data date change, newest first, as CSV. */
export function historyCsv(rows: HistoryRow[]): string {
  const head = ['Date', 'Changed by', 'Brand ID', 'Brand Name', 'Which date', 'Old date', 'New date', 'Old note', 'New note'];
  const body = rows.map((r) => [r.at.slice(0, 10), r.by, r.brandId, r.name, r.kind === 'price' ? 'Price' : 'Data', r.oldDate, r.newDate, r.oldNote, r.newNote]);
  return `\uFEFF${[head, ...body].map((l) => l.map(cell).join(',')).join('\r\n')}\r\n`;
}

/** A supplier's saved website password (verified staff with the permission only). */
export async function loadPassword(id: string, fetchFn: typeof fetch = fetch): Promise<Result<string>> {
  try {
    const res = await callBackendResult(`/api/supplier-master?secret=${encodeURIComponent(id)}`, undefined, fetchFn);
    const b = res.body as ({ password?: string } & Body) | null;
    return res.ok && typeof b?.password === 'string' ? { ok: true, data: b.password } : { ok: false, message: explain(res.status, b) };
  } catch (e) { return failure(e); }
}
