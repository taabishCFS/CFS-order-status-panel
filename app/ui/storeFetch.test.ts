import { describe, expect, it, vi } from 'vitest';
import { storeFetch } from './storeFetch';

describe('storeFetch', () => {
  it('sends the query to the server for the given store and returns what it answers', async () => {
    const backend = vi.fn(async () => new Response(JSON.stringify({ data: { order: { id: 'o' } } }), { status: 200 }));
    const res = await storeFetch('ud.myshopify.com', backend as unknown as typeof fetch)('shopify:admin/api/graphql.json', { method: 'POST', body: JSON.stringify({ query: 'query { a }', variables: { id: 1 } }) });
    expect(await res.json()).toEqual({ data: { order: { id: 'o' } } });
    const [path, init] = backend.mock.calls[0] as unknown as [string, RequestInit];
    expect(path).toBe('/api/shopify-read');
    expect(JSON.parse(String(init.body))).toEqual({ shop: 'ud.myshopify.com', query: 'query { a }', variables: { id: 1 } });
  });
  it('turns a refusal into a GraphQL error carrying its message', async () => {
    const backend = vi.fn(async () => new Response(JSON.stringify({ error: 'not_linked', message: 'That store is not linked.' }), { status: 403 }));
    const res = await storeFetch('x.myshopify.com', backend as unknown as typeof fetch)('u', { body: JSON.stringify({ query: 'query { a }' }) });
    expect(await res.json()).toEqual({ errors: [{ message: 'That store is not linked.' }] });
  });
});
