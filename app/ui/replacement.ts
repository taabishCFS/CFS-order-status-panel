import { callBackendResult } from './backend';

export interface ReplacementLine { lineId: string; title: string; variantTitle: string | null; sku: string | null; brand: string; quantity: number; statusId: number | null }
export interface ReplacementDraft { order: { name: string; shop: string }; replacementName: string; lines: ReplacementLine[] }
export interface ReplacementInput { lineIds: string[]; quantities: Record<string, number>; reason: string; type: string; reasonType: string; damagedBy: string; expectedDate: string; ticketId?: string; photos?: { resourceUrl: string; filename: string }[]; emailSupplier?: boolean }

export const TYPES = [{ value: 'chargeable', label: 'Rechargeable' }, { value: 'free', label: 'Non-rechargeable' }];
export const REASON_TYPES = [
  { value: 'damaged', label: 'Damaged' }, { value: 'wrong_order', label: 'Wrong Order' }, { value: 'change_of_order', label: 'Change of Order' },
  { value: 'item_missing_in_warehouse', label: 'Item Missing in Warehouse' },
];
export const DAMAGED_BY = [{ value: 'supplier', label: 'Supplier' }, { value: 'warehouse', label: 'Warehouse' }, { value: 'driver', label: 'Driver' }, { value: 'customer', label: 'Customer' }];

const EXPLAIN: Record<string, string> = {
  staff_not_verified: 'Only a verified staff member can do this.',
  reason_needed: 'Write the reason for the replacement.',
  type_needed: 'Choose the replacement type.',
  reason_type_needed: 'Choose the reason type.',
  expected_date_needed: 'Add the supplier expected date.',
  no_lines: 'Tick at least one item.',
  line_not_replaceable: 'One of the items cannot be replaced (it is cancelled or returned).',
  more_than_one_brand: 'More than one brand replacement is not allowed. Tick the items of one brand.',
  bad_qty: 'A quantity is not valid.',
  no_order: 'That order was not found.',
  other_store: 'Replacement orders can only be made when you are signed in to the main store.',
  photos_needed: 'Add at least one photo of the damage.',
  bad_photo: 'A photo was not uploaded properly. Add it again.',
  too_many_photos: 'Add at most 8 photos.',
  bad_request: 'Some details are missing or not valid.',
};
const say = (status: number, body: { error?: string; message?: string } | null) =>
  (body?.error === 'no_permission' && body.message) || (body?.error === 'shopify' && body.message ? `Shopify said: ${body.message}` : '') || (body?.error && EXPLAIN[body.error]) || `The server answered with status ${status}.`;
const failure = (e: unknown) => ({ ok: false as const, message: e instanceof Error ? e.message : String(e) });

export async function loadReplacementDraft(orderNumber: string, fetchFn: typeof fetch = fetch): Promise<{ ok: true; data: ReplacementDraft } | { ok: false; message: string }> {
  try {
    const res = await callBackendResult(`/api/orders/${orderNumber}/replacement`, undefined, fetchFn);
    const b = res.body as (ReplacementDraft & { error?: string }) | null;
    return res.ok && b && Array.isArray(b.lines) ? { ok: true, data: b } : { ok: false, message: say(res.status, b) };
  } catch (e) { return failure(e); }
}

export async function createReplacementOrder(orderNumber: string, input: ReplacementInput, fetchFn: typeof fetch = fetch): Promise<{ ok: true; data: { orderId: string; name: string; issues: number; warnings: string[]; supplierEmails: number } } | { ok: false; message: string }> {
  try {
    const res = await callBackendResult(`/api/orders/${orderNumber}/replacement`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(input) }, fetchFn);
    const b = res.body as { orderId?: string; name?: string; issues?: number; warnings?: string[]; supplierEmail?: { emails?: number } | null; error?: string; message?: string } | null;
    return res.ok && b?.orderId ? { ok: true, data: { orderId: b.orderId, name: b.name ?? '', issues: b.issues ?? 0, warnings: b.warnings ?? [], supplierEmails: b.supplierEmail?.emails ?? 0 } } : { ok: false, message: say(res.status, b) };
  } catch (e) { return failure(e); }
}
