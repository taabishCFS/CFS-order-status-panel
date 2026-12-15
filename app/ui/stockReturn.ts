import { callBackendResult } from './backend';

export interface StockReturn { action: string; lineIds: string[]; statusId: number; remarks: string; warehouseCode: string; rma: string; creditFoc: string }

/** Put the goods of these lines in the stock list (FS / SBTS / DISP / SCRAP), just before their status is saved. */
export async function recordStockReturn(orderGid: string, body: StockReturn, fetchFn: typeof fetch = fetch): Promise<{ ok: true } | { ok: false; message: string }> {
  const id = orderGid.split('/').pop();
  try {
    const res = await callBackendResult(`/api/orders/${id}/stock-return`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }, fetchFn);
    if (res.ok) return { ok: true };
    const b = res.body as { error?: string; message?: string } | null;
    const why = b?.message ?? ({ staff_not_verified: 'a verified Shopify staff sign-in is needed', no_brand: 'an item has no brand', no_code: 'an item has no product code', no_lines: 'the items were not found' } as Record<string, string>)[b?.error ?? ''] ?? `error ${res.status}`;
    return { ok: false, message: `The stock could not be recorded (${why}). No status change was made.` };
  } catch {
    return { ok: false, message: 'The stock could not be recorded (no connection). No status change was made.' };
  }
}
