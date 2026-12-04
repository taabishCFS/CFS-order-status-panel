import { describe, expect, it } from 'vitest';
import { pillColour, statusRows } from './statusHistory';

const by = { name: 'ABEER', source: 'verified' } as never;
const lines = [{ id: 'L1', title: 'Coffee Table', variantTitle: null, sku: '108051', quantity: 1 }];

describe('status history rows', () => {
  it('lists one row per change, newest first, with code and name', () => {
    const history = [
      { id: 'h2', at: '2026-12-02T15:24:12Z', by, scope: 'lines', changes: [{ target: 'L1', fromId: 1, toId: 35, toLabel: 'In Stock with Supplier' }] },
      { id: 'h1', at: '2026-12-01T15:07:25Z', by, scope: 'order', changes: [{ target: 'order', fromId: null, toId: 1, toLabel: 'Payment Process' }] },
    ] as never;
    const rows = statusRows(history, lines);
    expect(rows.map((r) => r.status)).toEqual(['In Stock with Supplier', 'Payment Process']);
    expect(rows[1]).toMatchObject({ code: '---', name: 'Whole order' });
    expect(rows[0]).toMatchObject({ code: '108051', name: 'Coffee Table', qty: '1', operator: 'ABEER' });
  });
  it('keeps one colour per status', () => {
    expect(pillColour(35)).toBe(pillColour(35));
  });
});
