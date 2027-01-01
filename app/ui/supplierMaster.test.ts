import { describe, expect, it } from 'vitest';
import { parseMasterCsv, reportCsv, reportRows, type MasterRow } from './supplierMaster';

const due = (state: MasterRow['price']['state'], date: string | null = null, daysSince: number | null = null) => ({ due: date, daysSince, daysToDue: null, state });
const row = (over: Partial<MasterRow>): MasterRow => ({
  id: 'a', brandId: 1, name: 'A', vendor: '', deliveryTime: '', website: '', comments: '', stockSource: 'email', stockFrequency: 'daily', active: true,
  priceDate: '', priceNote: '', dataDate: '', dataNote: '', price: due('none'), data: due('none'), ...over,
});

describe('master sheet CSV', () => {
  it('reads only the wanted columns and never the login columns', () => {
    const csv = 'Brand ID,Brand Name,Price Last Update,Data Last Update,Stock Frequency,Stock Sources,Stock Format,User Name,Password\r\n236,Actona,2026-12-22,In Process,3 Times a Week,Email,Stock List,me@x.com,secret\r\n';
    const out = parseMasterCsv(csv);
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.rows[0]).toMatchObject({ name: 'Actona', brandId: '236', priceLast: '2026-12-22', dataLast: 'In Process', frequency: '3 Times a Week', source: 'Email', format: 'Stock List' });
    expect(JSON.stringify(out.rows)).not.toContain('secret');
    expect(JSON.stringify(out.rows)).not.toContain('me@x.com');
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
