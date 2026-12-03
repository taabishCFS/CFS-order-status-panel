// Test helper for a read-only store: copy the newest orders into the app (reading only, nothing is changed in Shopify).
import { callBackendResult } from './backend';

type Page = { count?: number; endCursor?: string | null; hasNext?: boolean; error?: string; message?: string } | null;

/** Copies the newest orders, five a page, for `pages` pages. Returns how many orders were saved. */
export async function fetchNewestOrders(pages = 2, fetchFn: typeof fetch = fetch): Promise<{ ok: true; count: number } | { ok: false; message: string }> {
  let after: string | null = null;
  let count = 0;
  try {
    for (let i = 0; i < pages; i += 1) {
      const res = await callBackendResult('/api/backfill', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ after, newest: true }) }, fetchFn);
      const body = res.body as Page;
      if (!res.ok) return { ok: false, message: body?.message ?? `The server answered with status ${res.status}.` };
      count += body?.count ?? 0;
      if (!body?.hasNext || !body.endCursor) break;
      after = body.endCursor;
    }
    return { ok: true, count };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : String(e) };
  }
}
