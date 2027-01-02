import { describe, expect, it } from 'vitest';
import { historyCsv, masterCsv, parseMasterCsv, reportCsv, reportRows, type MasterRow } from './supplierMaster';

const due = (state: MasterRow['price']['state'], date: string | null = null, daysSince: number | null = null) => ({ due: date, daysSince, daysToDue: null, state });
const row = (over: Partial<MasterRow>): MasterRow => ({
  id: 'a', brandId: 1, name: 'A', vendor: '', deliveryTime: '', website: '', comments: '', stockSource: 'email', stockFrequency: 'daily', active: true,
  stockFormat: '', account: '', delivery: '', paymentTerms: '', creditLimit: '', supplierEmail: '', address: '', contactNo: '', sdPercent: '', markup: '', loginUser: '', hasPassword: false,
  priceDate: '', priceNote: '', dataDate: '', dataNote: '', price: due('none'), data: due('none'), ...over,
});

describe('master sheet CSV', () => {
  it('reads every column, including the logins (they are saved encrypted by the server)', () => {
    const csv = 'Brand ID,Brand Name,Price Last Update,Data Last Update,Stock Frequency,Stock Sources,Stock Format,User Name,Password\r\n236,Actona,2026-12-22,In Process,3 Times a Week,Email,Stock List,me@x.com,secret\r\n';
    const out = parseMasterCsv(csv);
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.rows[0]).toMatchObject({ name: 'Actona', brandId: '236', priceLast: '2026-12-22', dataLast: 'In Process', frequency: '3 Times a Week', source: 'Email', format: 'Stock List' });
    expect(out.rows[0]).toMatchObject({ loginUser: 'me@x.com', loginPassword: 'secret' });
  });
  it('asks for a Brand Name heading', () => {
    expect(parseMasterCsv('Name of thing\r\nx\r\n').ok).toBe(false);
  });
});

describe('reports', () => {
  it('puts the oldest date first and suppliers with no date last', () => {
    const rows = [row({ id: '1', name: 'New', priceDate: '2026-12-01' }), row({ id: '2', name: 'None' }), row({ id: '3', name: 'Old', priceDate: '2026-01-05' })];
    expect(reportRows(rows, 'price').map((r) => r.name)).toEqual(['Old', 'New', 'None']);
  });
  it('writes a CSV with the status', () => {
    const csv = reportCsv([row({ name: 'Acme, Ltd', priceDate: '2026-01-01', price: due('overdue', '2026-05-01', 200) })], 'price');
    expect(csv).toContain('Price Last Update');
    expect(csv).toContain('"Acme, Ltd"');
    expect(csv).toContain('Overdue');
  });
});

describe('exports', () => {
  it('writes the master with the sheet headings, in order, and never the password', () => {
    const csv = masterCsv([
      row({ brandId: 236, name: 'Actona', stockSource: 'email', stockFormat: 'Stock List', stockFrequency: 'three_weekly', priceDate: '2026-12-22', dataNote: 'In Process', account: 'Credit', loginUser: 'me@x.com', hasPassword: true, loginPassword: 'secret', markup: '0.8' }),
      row({ id: 'z', name: 'Gone', active: false }),
    ]);
    const [head, line] = csv.replace('\uFEFF', '').split('\r\n');
    expect(head).toBe('Brand ID,Brand Name,Delivery Time,Price Last Update,Data Last Update,Stock Frequency,Stock Sources,Stock Format,Account,Delivery,paymentTerms,CreditLimit,Brand Website,Supplier Email ID,Address,Contact No,User Name,Password,Comments,SD %,Markup,FTP Host,In Stock Up To (Weeks)');
    expect(line).toBe('236,Actona,,2026-12-22,In Process,3 Times a Week,Email,Stock List,Credit,,,,,,,,me@x.com,,,,0.8,,');
    expect(csv).not.toContain('secret');
    expect(csv).not.toContain('Gone');
  });
  it('writes the date history', () => {
    const csv = historyCsv([{ brandId: 1, name: 'A', kind: 'price', oldDate: '2026-01-01', newDate: '2026-02-01', oldNote: null, newNote: null, by: 'Sam', at: '2027-01-01T10:00:00.000Z' }]);
    expect(csv).toContain('2027-01-01,Sam,1,A,Price,2026-01-01,2026-02-01');
  });
});
