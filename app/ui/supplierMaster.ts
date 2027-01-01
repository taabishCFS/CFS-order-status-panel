// The supplier master list: stock source and frequency, and the price and data last-updated dates (Supplier master page).
// Every call returns { ok: false, message } instead of throwing.
import { callBackendResult } from './backend';
import { MAX_IMPORT_BYTES, splitCsv } from './brandTermsImport';

export { MAX_IMPORT_BYTES };
export const MAX_ROWS = 2000;

export const SOURCES: Record<string, string> = { email: 'Email', online: 'Online (website login)', scrape: 'Scrape (website)', none: 'None' };
export const FREQUENCIES: Record<string, string> = { daily: 'Daily', three_weekly: '3 times a week', weekly: 'Weekly', none: 'None' };

export type DueState = 'none' | 'ok' | 'soon' | 'overdue';
export interface Due { due: string | null; daysSince: number | null; daysToDue: number | null; state: DueState }
export interface MasterRow {
  id: string; brandId: number | null; name: string; vendor: string; deliveryTime: string; website: string; comments: string;
  stockSource: string; stockFrequency: string; active: boolean;
  priceDate: string; priceNote: string; dataDate: string; dataNote: string; price: Due; data: Due;
}
export interface MasterList { rows: MasterRow[]; months: number; vendors: string[] }
export interface SheetRow { line: number; name: string; brandId?: string; deliveryTime?: string; priceLast?: string; dataLast?: string; frequency?: string; source?: string; format?: string; website?: string; comments?: string }
export interface ImportResult { saved: number; created: number; unchanged: number; linked: number; rejected: { line: number | null; reason: string }[]; rejectedCount: number }
export interface LogEntry { kind: 'price' | 'data'; oldDate: string | null; newDate: string | null; oldNote: string | null; newNote: string | null; by: string | null; at: string }

type Body = { error?: string; message?: string } | null;
const EXPLAIN: Record<string, string> = {
  staff_not_verified: 'Only a verified staff member can change suppliers.',
  no_permission: 'You do not have permission to change suppliers. Ask a manager.',
  too_many_rows: `Please import at most ${MAX_ROWS} suppliers at a time.`,
};
const explain = (status: number, body: Body): string => (body?.error && (EXPLAIN[body.error] ?? body.message)) || `The server answered with status ${status}.`;
const failure = (e: unknown) => ({ ok: false as const, message: e instanceof Error ? e.message : String(e) });
type Result<T> = { ok: true; data: T } | { ok: false; message: string };

export async function loadMaster(fetchFn: typeof fetch = fetch): Promise<Result<MasterList>> {
  try {
    const res = await callBackendResult('/api/supplier-master', undefined, fetchFn);
    const b = res.body as (Partial<MasterList> & Body) | null;
    return res.ok && Array.isArray(b?.rows) ? { ok: true, data: { rows: b.rows, months: b.months ?? 4, vendors: b.vendors ?? [] } } : { ok: false, message: explain(res.status, b) };
  } catch (e) { return failure(e); }
}

const post = async <T,>(payload: unknown, pick: (b: T) => boolean, fetchFn: typeof fetch): Promise<Result<T>> => {
  try {
    const res = await callBackendResult('/api/supplier-master', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) }, fetchFn);
    const b = res.body as (T & Body) | null;
    return res.ok && b && pick(b) ? { ok: true, data: b } : { ok: false, message: explain(res.status, b) };
  } catch (e) { return failure(e); }
};

export const saveSupplierMaster = (row: Partial<MasterRow> & { name: string }, fetchFn: typeof fetch = fetch) =>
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
// Only these columns are read. The sheet's login and password columns are never looked at.
const COLUMNS: Record<Exclude<keyof SheetRow, 'line'>, string[]> = {
  name: ['brandname', 'brand', 'supplier', 'suppliername'],
  brandId: ['brandid', 'id'],
  deliveryTime: ['deliverytime', 'leadtime'],
  priceLast: ['pricelastupdate', 'pricelastupdated'],
  dataLast: ['datalastupdate', 'datalastupdated'],
  frequency: ['stockfrequency', 'frequency'],
  source: ['stocksources', 'stocksource'],
  format: ['stockformat'],
  website: ['brandwebsite', 'website'],
  comments: ['comments', 'comment'],
};

/** The master sheet saved as CSV. The first row must have a Brand Name heading; the other columns are optional. */
export function parseMasterCsv(text: string): { ok: true; rows: SheetRow[] } | { ok: false; message: string } {
  const all = splitCsv(text);
  const header = (all[0] ?? []).map(clean);
  const at = (key: keyof typeof COLUMNS) => header.findIndex((h) => COLUMNS[key].includes(h));
  if (at('name') < 0) return { ok: false, message: 'The first row must have a Brand Name heading. Save the master sheet ("CFS Online" tab) as CSV and try again.' };
  const cols = Object.fromEntries((Object.keys(COLUMNS) as (keyof typeof COLUMNS)[]).map((k) => [k, at(k)])) as Record<keyof typeof COLUMNS, number>;
  const rows: SheetRow[] = [];
  all.slice(1).forEach((cells, i) => {
    if (cells.every((c) => c.trim() === '')) return;
    const row: SheetRow = { line: i + 2, name: (cells[cols.name] ?? '').trim() };
    for (const key of Object.keys(COLUMNS) as (keyof typeof COLUMNS)[]) if (key !== 'name' && cols[key] >= 0) (row as unknown as Record<string, string>)[key] = (cells[cols[key]] ?? '').trim();
    rows.push(row);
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
