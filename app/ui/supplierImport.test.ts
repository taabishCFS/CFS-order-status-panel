import { describe, expect, it, vi } from 'vitest';
import { importSuppliers, importSummary, parseSupplierCsv, suppliersCsv } from './supplierImport';

const reply = (status: number, body: unknown) => vi.fn(async () => ({ ok: status < 300, status, json: async () => body })) as unknown as typeof fetch;

describe('parseSupplierCsv', () => {
  it('reads the supplier sheet columns in any order and case, skipping blank lines', () => {
    const r = parseSupplierCsv('Order process,Brand Name,EMAIL\r\nWEBSITE,Actona Group (Moda),a@a.com\r\n,,\r\nORDER FORM,"Axis, Ltd",b@b.com\r\n');
    expect(r).toEqual({ ok: true, rows: [
      { line: 2, brand: 'Actona Group (Moda)', email: 'a@a.com', process: 'WEBSITE' },
      { line: 4, brand: 'Axis, Ltd', email: 'b@b.com', process: 'ORDER FORM' },
    ] });
  });
  it('needs a Brand heading and at least one row', () => {
    expect(parseSupplierCsv('Name,Email\nA,a@a.com').ok).toBe(false);
    expect(parseSupplierCsv('Brand,Email\n').ok).toBe(false);
  });
  it('only passes columns the sheet has, so a missing column leaves values alone', () => {
    const r = parseSupplierCsv('Brand\nA');
    expect(r).toEqual({ ok: true, rows: [{ line: 2, brand: 'A' }] });
  });
});

describe('importSuppliers', () => {
  it('posts the rows and returns the counts', async () => {
    const f = reply(200, { saved: 2, created: 1, unchanged: 0, rejected: [], rejectedCount: 0 });
    const r = await importSuppliers([{ line: 2, brand: 'A' }], f);
    expect(r).toMatchObject({ ok: true, result: { saved: 2 } });
    expect(JSON.parse((f as unknown as ReturnType<typeof vi.fn>).mock.calls[0][1].body)).toEqual({ rows: [{ line: 2, brand: 'A' }] });
  });
  it('explains a refusal', async () => {
    expect(await importSuppliers([], reply(403, { error: 'staff_not_verified' }))).toEqual({ ok: false, message: 'Only a verified staff member can change suppliers.' });
  });
  it('summarises', () => {
    expect(importSummary({ saved: 70, created: 68, unchanged: 1, rejected: [], rejectedCount: 2 })).toBe('Import finished: 70 suppliers saved, 68 new, 1 left as they were (nothing to change), 2 skipped.');
  });
});

describe('suppliersCsv', () => {
  it('writes the list in the layout the import reads, quoting commas', () => {
    expect(suppliersCsv([{ brand: 'Axis, Ltd', email: 'b@b.com', cc: '', handOrdered: false, address: '' }, { brand: 'Actona', email: '', cc: 'c@c.com', handOrdered: true, address: 'Unit 1' }]))
      .toBe('Brand Name,Email,Copy to,Order process,Collection address\r\n"Axis, Ltd",b@b.com,,ORDER FORM,\r\nActona,,c@c.com,WEBSITE,Unit 1\r\n');
  });
});
