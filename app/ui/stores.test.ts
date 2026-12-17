import { describe, expect, it } from 'vitest';
import { QUIET_HOURS, quietStores, type StoreRow } from './stores';

const NOW = Date.parse('2026-12-17T12:00:00Z');
const store = (over: Partial<StoreRow>): StoreRow => ({ shop: 'a.myshopify.com', name: 'A', siteCode: null, isHub: false, linked: true, installed: true, readOnly: false, orders: 5, lastOrderAt: '2026-12-17T08:00:00Z', ...over });

describe('quietStores', () => {
  it('names a linked, installed store with no order for more than 48 hours', () => {
    expect(QUIET_HOURS).toBe(48);
    const quiet = store({ shop: 'q.myshopify.com', lastOrderAt: '2026-12-14T12:00:00Z' });
    expect(quietStores([store({}), quiet], NOW)).toEqual([quiet]);
  });
  it('leaves out a store with a recent order, none yet, not installed, or not linked', () => {
    const old = '2026-12-01T00:00:00Z';
    expect(quietStores([store({ lastOrderAt: '2026-12-16T13:00:00Z' }), store({ orders: 0, lastOrderAt: null }), store({ installed: false, lastOrderAt: old }), store({ linked: false, lastOrderAt: old })], NOW)).toEqual([]);
  });
});
