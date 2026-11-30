import { describe, expect, it } from 'vitest';
import { creditSearch, markReceived, saveAmount } from './creditNotes';

const reply = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })) as unknown as typeof fetch;

describe('Credit Note page', () => {
  it('builds the query', () => {
    expect(creditSearch({ brand: 'Acme', status: '21', q: ' 1001 ', page: 2, all: false })).toBe('brand=Acme&status=21&q=1001&page=2');
    expect(creditSearch({ brand: '', status: '', q: '', page: 1, all: true })).toBe('all=1');
  });
  it('explains refusals in plain words', async () => {
    expect(await saveAmount(1, 'x', reply(400, { error: 'bad_amount' }))).toEqual({ ok: false, message: 'Type the credit amount in pounds and pence, like 125.50.' });
    expect(await markReceived([1], reply(200, { ok: true, count: 1 }))).toEqual({ ok: true, data: { count: 1 } });
  });
});
