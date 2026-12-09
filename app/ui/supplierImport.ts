// Supplier list spreadsheet import (saved as CSV) and a download that doubles as the sample.
// Columns: Brand, Email, Copy to (optional), Order process (WEBSITE or ORDER FORM), Collection address (optional). Any order, any case.
// Every call returns { ok: false, message } instead of throwing.
import { callBackendResult } from './backend';
import { MAX_IMPORT_BYTES, splitCsv } from './brandTermsImport';
import type { Supplier } from './supplierChase';

export { MAX_IMPORT_BYTES };
export const MAX_SUPPLIER_ROWS = 2000;

export interface SupplierRow { line: number; brand: string; email?: string; cc?: string; process?: string; address?: string }
export interface SupplierImportResult { saved: number; created: number; unchanged: number; rejected: { line: number | null; reason: string }[]; rejectedCount: number }

const clean = (h: string) => h.trim().toLowerCase().replace(/[^a-z]/g, '');
const COLUMNS: Record<keyof Omit<SupplierRow, 'line'>, string[]> = {
  brand: ['brand', 'brandname', 'supplier', 'suppliername', 'vendor'],
  email: ['email', 'supplieremail', 'emailaddress'],
  cc: ['copyto', 'copy', 'cc', 'copyemail', 'copyaddress'],
  process: ['orderprocess', 'process', 'orderedby', 'howordered'],
  address: ['collectionaddress', 'address'],
};

/** The suppliers in a spreadsheet saved as CSV. The first row must have a Brand heading; the other columns are optional. */
export function parseSupplierCsv(text: string): { ok: true; rows: SupplierRow[] } | { ok: false; message: string } {
  const all = splitCsv(text);
  const header = (all[0] ?? []).map(clean);
  const at = (key: keyof typeof COLUMNS) => header.findIndex((h) => COLUMNS[key].includes(h));
  const brandAt = at('brand');
  if (brandAt < 0) return { ok: false, message: 'The first row must have the headings Brand (or Brand Name), Email and Order process. Download the supplier list to see the layout.' };
  const cols = { email: at('email'), cc: at('cc'), process: at('process'), address: at('address') };
  const rows: SupplierRow[] = [];
  all.slice(1).forEach((cells, i) => {
    if (cells.every((c) => c.trim() === '')) return;
    const row: SupplierRow = { line: i + 2, brand: (cells[brandAt] ?? '').trim() };
    for (const key of ['email', 'cc', 'process', 'address'] as const) if (cols[key] >= 0) row[key] = (cells[cols[key]] ?? '').trim();
    rows.push(row);
  });
  if (rows.length === 0) return { ok: false, message: 'The file has no suppliers in it.' };
  if (rows.length > MAX_SUPPLIER_ROWS) return { ok: false, message: `The file has ${rows.length} suppliers. Please import at most ${MAX_SUPPLIER_ROWS} at a time.` };
  return { ok: true, rows };
}

const EXPLAIN: Record<string, string> = {
  staff_not_verified: 'Only a verified staff member can change suppliers.',
  no_permission: 'You do not have permission to change suppliers. Ask a manager.',
  too_many_rows: `Please import at most ${MAX_SUPPLIER_ROWS} suppliers at a time.`,
  bad_request: 'That file could not be used.',
};

export async function importSuppliers(rows: SupplierRow[], fetchFn: typeof fetch = fetch): Promise<{ ok: true; result: SupplierImportResult } | { ok: false; message: string }> {
  try {
    const res = await callBackendResult('/api/suppliers', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ rows }) }, fetchFn);
    const body = res.body as (SupplierImportResult & { error?: string; message?: string }) | null;
    if (res.ok && typeof body?.saved === 'number') return { ok: true, result: body };
    return { ok: false, message: (body?.error && (EXPLAIN[body.error] ?? body.message)) || `The server answered with status ${res.status}.` };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : String(e) };
  }
}

/** A short sentence for what an import did. */
export function importSummary(r: SupplierImportResult): string {
  const parts = [`${r.saved} suppliers saved`];
  if (r.created) parts.push(`${r.created} new`);
  if (r.unchanged) parts.push(`${r.unchanged} left as they were (nothing to change)`);
  if (r.rejectedCount) parts.push(`${r.rejectedCount} skipped`);
  return `Import finished: ${parts.join(', ')}.`;
}

const cell = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/** The current supplier list as CSV text, in the layout the import reads. */
export function suppliersCsv(rows: Supplier[]): string {
  const lines = [['Brand Name', 'Email', 'Copy to', 'Order process', 'Collection address'], ...rows.map((s) => [s.brand, s.email, s.cc, s.handOrdered ? 'WEBSITE' : 'ORDER FORM', s.address ?? ''])];
  return `${lines.map((l) => l.map(cell).join(',')).join('\r\n')}\r\n`;
}
