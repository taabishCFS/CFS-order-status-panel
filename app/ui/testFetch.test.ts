import { describe, expect, it } from 'vitest';
import { fetchNewestOrders } from './testFetch';

describe('fetchNewestOrders', () => {
  it('copies two pages of the newest orders and adds them up', async () => {
    const bodies: unknown[] = [];
    const pages = [{ count: 5, endCursor: 'c1', hasNext: true }, { count: 5, endCursor: 'c2', hasNext: true }];
    const fetchFn = (async (_u: string, init?: RequestInit) => { bodies.push(JSON.parse(String(init?.body))); return Response.json(pages[bodies.length - 1]); }) as unknown as typeof fetch;
    expect(await fetchNewestOrders(2, fetchFn)).toEqual({ ok: true, count: 10 });
    expect(bodies).toEqual([{ after: null, newest: true }, { after: 'c1', newest: true }]);
  });
  it('stops early when the store has fewer orders', async () => {
    let calls = 0;
    const fetchFn = (async () => { calls += 1; return Response.json({ count: 3, endCursor: null, hasNext: false }); }) as unknown as typeof fetch;
    expect(await fetchNewestOrders(2, fetchFn)).toEqual({ ok: true, count: 3 });
    expect(calls).toBe(1);
  });
  it('reports a failure', async () => {
    const fetchFn = (async () => Response.json({ error: 'backfill_failed', message: 'boom' }, { status: 500 })) as unknown as typeof fetch;
    expect(await fetchNewestOrders(2, fetchFn)).toEqual({ ok: false, message: 'boom' });
  });
});
