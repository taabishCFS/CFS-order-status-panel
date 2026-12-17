// A `fetch` for the order page that reads another store. The order page's loaders (loadOrderDetail, loadCustomerBlock, loadState) take
// a fetch function and call it with a Shopify GraphQL body; for another store's order this one sends the query to our server, which
// runs it on that store with that store's own key (reading only).
import { callBackendResult } from './backend';

export function storeFetch(shop: string, fetchImpl: typeof fetch = fetch): typeof fetch {
  return (async (_url: RequestInfo | URL, init?: RequestInit) => {
    const { query, variables } = JSON.parse(String(init?.body ?? '{}'));
    const res = await callBackendResult('/api/shopify-read', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ shop, query, variables }) }, fetchImpl);
    const body = res.body as { error?: string; message?: string } | null;
    // A refusal becomes a GraphQL-style error so the loaders show its message.
    const answer = res.ok ? body : { errors: [{ message: body?.message ?? `The server answered with status ${res.status}.` }] };
    return new Response(JSON.stringify(answer), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
}

const ENDPOINT = 'shopify:admin/api/graphql.json';

// While an order of another store is open, the page's direct Shopify calls (the status record, tags ...) go through the server for that store.
// Who is signed in (the staff query) stays with the store the app is open in. Returns a function that puts things back.
export function installStoreFetch(shop: string, target: { fetch: typeof fetch } = globalThis): () => void {
  const original = target.fetch;
  const routed = storeFetch(shop, original);
  const patched = ((input: RequestInfo | URL, init?: RequestInit) => {
    const staffCall = /staffmember/i.test(String(init?.body ?? ''));
    return String(input) === ENDPOINT && !staffCall ? routed(input, init) : original(input, init);
  }) as typeof fetch;
  target.fetch = patched;
  return () => { if (target.fetch === patched) target.fetch = original; };
}
