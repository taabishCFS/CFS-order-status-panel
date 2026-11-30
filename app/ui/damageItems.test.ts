import { describe, expect, it } from 'vitest';
import { addDamage, damageSearch } from './damageItems';

describe('Damage Item(s)', () => {
  it('builds the query', () => {
    expect(damageSearch({ brand: 'Acme', q: ' 1038 ', page: 2, all: false })).toBe('brand=Acme&q=1038&page=2');
    expect(damageSearch({ brand: '', q: '', page: 1, all: true })).toBe('all=1');
  });

  it('uploads the photo to Shopify, then records the damage', async () => {
    const seen: string[] = [];
    const fetchFn = (async (url: string, init?: RequestInit) => {
      seen.push(url);
      if (url === 'https://upload.example/') return new Response(null, { status: 201 });
      const body = JSON.parse(String(init?.body));
      if (body.stage) return Response.json({ ok: true, target: { url: 'https://upload.example/', resourceUrl: 'https://x.googleapis.com/f', parameters: [{ name: 'key', value: 'k' }] } });
      return Response.json({ ok: true, item: { id: 1, title: 'Sofa', ...body.add } });
    }) as unknown as typeof fetch;
    const file = new File(['x'], 'damage.jpg', { type: 'image/jpeg' });
    const r = await addDamage('1038', { lineId: 'L1', qty: 1, reason: 'Torn' }, file, fetchFn);
    expect(r).toMatchObject({ ok: true, data: { id: 1, lineId: 'L1', resourceUrl: 'https://x.googleapis.com/f' } });
    expect(seen).toEqual(['/api/orders/1038/damage', 'https://upload.example/', '/api/orders/1038/damage']);
  });

  it('stops when the photo upload fails', async () => {
    const fetchFn = (async (url: string) => (url.startsWith('https://upload')
      ? new Response(null, { status: 500 })
      : Response.json({ ok: true, target: { url: 'https://upload.example/', resourceUrl: 'r', parameters: [] } }))) as unknown as typeof fetch;
    const r = await addDamage('1038', { lineId: 'L1', qty: 1, reason: '' }, new File(['x'], 'a.jpg', { type: 'image/jpeg' }), fetchFn);
    expect(r).toEqual({ ok: false, message: 'The photo could not be uploaded (status 500). Try again.' });
  });
});
