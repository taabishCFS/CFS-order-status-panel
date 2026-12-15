// Mark Balance Paid under Totals: marks the order paid in Shopify; the page then reloads its figures.
import { callBackendResult } from './backend';

type Body = { error?: string; message?: string } | null;
const MESSAGES: Record<string, string> = {
  staff_not_verified: 'Only signed-in staff can do this.',
  no_permission: 'You do not have the "Mark balance paid" permission. Ask a manager.',
  no_order: 'This order is not in Shopify.',
  no_balance: 'This order has no balance to pay.',
  cannot: 'Shopify will not let this order be marked as paid (for example it is cancelled or already paid).',
};
const explain = (status: number, b: Body): string => (b?.error === 'shopify' && b.message ? `Shopify said: ${b.message}` : '') || (b?.error && MESSAGES[b.error]) || b?.message || `The server answered with status ${status}.`;

export async function markBalancePaid(orderNumericId: string, fetchFn: typeof fetch = fetch): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    const res = await callBackendResult(`/api/orders/${orderNumericId}/mark-paid`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }, fetchFn);
    return res.ok ? { ok: true } : { ok: false, message: explain(res.status, res.body as Body) };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : String(e) };
  }
}

/** Visible only to staff who may do it. `permissions` is what api/whoami returns. */
export const canMarkPaid = (p: { keys?: string[] } | null | undefined): boolean => Boolean(p?.keys?.includes('mark_balance_paid'));
