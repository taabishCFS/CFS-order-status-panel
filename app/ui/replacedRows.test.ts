import { describe, expect, it } from 'vitest';
import type { HistoryEntry } from '../../extensions/cfs-order-status/src/types';
import type { DetailLine } from './orderDetail';
import { lineWords, placeRemoved, replacedBy } from './replacedRows';

const money = (amount: string) => ({ amount, currency: 'GBP' });
const line = (over: Partial<DetailLine>): DetailLine => ({ id: 'L', title: 'Novero Table 230cm', variantTitle: null, sku: '31546', vendor: null, quantity: 1, unit: money('1619.99'), discount: null, offer: null, coupon: null, final: null, ...over });
const entry = (from: string | null, to: string, name = 'Junaid'): HistoryEntry => ({ id: 'h1', at: '2026-12-08T10:00:00Z', by: { id: null, name, source: 'self-declared' }, scope: 'product', changes: [], values: [{ target: 'Product', from, to }] });

describe('replaced items', () => {
  const old = line({ id: 'OLD' });
  const fresh = line({ id: 'NEW', title: 'Novero Table 200cm', unit: money('1509.99'), quantity: 2 });
  const history = [entry(lineWords(old), lineWords(fresh))];

  it('writes a line in the words the history uses', () => {
    expect(lineWords(old)).toBe('Novero Table 230cm x 1 = £1619.99');
    expect(lineWords(line({ variantTitle: 'Oak', quantity: 2, unit: money('10.00') }))).toBe('Novero Table 230cm (Oak) x 2 = £20.00');
    expect(lineWords(line({ variantTitle: 'Default Title' }))).toBe('Novero Table 230cm x 1 = £1619.99');
  });
  it('says who swapped the item', () => {
    expect(replacedBy(history, old)).toEqual({ name: 'Junaid', at: '2026-12-08T10:00:00Z' });
    expect(replacedBy([], old)).toBeNull();
  });
  it('puts the greyed row above the product that replaced it, and the rest at the top', () => {
    const lost = line({ id: 'LOST', title: 'Removed in Shopify' });
    const placed = placeRemoved([fresh], [old, lost], history);
    expect(placed.before.get('NEW')).toEqual([old]);
    expect(placed.top).toEqual([lost]);
  });
  it('follows a chain of swaps to the product now on the order, oldest first', () => {
    const middle = line({ id: 'MID', title: 'Novero Table 215cm', unit: money('1559.99') });
    const chain = [entry(lineWords(old), lineWords(middle)), { ...entry(lineWords(middle), lineWords(fresh)), id: 'h2' }];
    const placed = placeRemoved([fresh], [middle, old], chain);
    expect(placed.before.get('NEW')).toEqual([old, middle]);
    expect(placed.top).toEqual([]);
  });
  it('ignores history entries that are not product changes', () => {
    const other = { ...history[0], scope: 'order' } as unknown as HistoryEntry;
    expect(replacedBy([other], old)).toBeNull();
  });
});
