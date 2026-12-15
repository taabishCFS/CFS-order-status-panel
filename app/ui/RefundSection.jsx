import { useEffect, useState } from 'react';
import LegacyButton from './LegacyButton.jsx';
import { applyRefundRequest } from '../../extensions/cfs-order-status/src/detailState';
import { REASON_OPTIONS, addRefund, fullRefundMinor, loadRefunds, moneyText, refundSummary } from './refunds';

const newKey = () => `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
const blank = () => ({ clientKey: newKey(), reason: '', type: '', amount: '', notes: '' });
const when = (iso) => new Date(iso).toLocaleString('en-GB');

// Payment & Refund: tick REFUND to ask for a refund. The request goes on a list for accounts; no money moves here.
export default function RefundSection({ id, detail, picked, writer, verified, setNotice, slot }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(blank);
  const [list, setList] = useState(null); // { requests, refundableMinor }
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const reload = () => loadRefunds(id).then((r) => {
    if (r.ok) setList(r);
    else setError(`Refund requests could not be loaded: ${r.message}`);
  });
  useEffect(() => { reload(); }, [id]);

  // Read the value now: a later state update would find the event's target already gone.
  const set = (key) => (e) => { const value = e.currentTarget.value; setForm((f) => ({ ...f, [key]: value })); };
  // The products are the ones ticked in the Items table above.
  const lineIds = picked;
  const titleOf = (lineId) => detail.lines.find((l) => l.id === lineId)?.title ?? 'Removed line';

  async function submit() {
    setBusy(true);
    setError(null);
    const res = await addRefund(id, { ...form, lineIds, amount: shownAmount });
    if (!res.ok) { setBusy(false); setError(res.message); return; }
    const r = res.request;
    // The request is saved. Record it in the history; if that fails the request still stands.
    const recorded = await writer.write((state, meta) => applyRefundRequest(state, { summary: refundSummary(r.type, r.amountMinor, r.reason), notes: form.notes, ...meta }));
    setBusy(false);
    setOpen(false);
    setForm(blank());
    if (!recorded) setNotice({ tone: 'warning', text: 'The refund request was saved, but the history entry was not recorded.' });
    await reload();
  }

  // Full Refund: the amount is worked out from the ticked products (everything refundable when none are ticked).
  // Part Refund: staff type the amount.
  const full = form.type === 'full' && list ? fullRefundMinor(detail.lines, lineIds, list.refundableMinor) : null;
  const shownAmount = full !== null ? moneyText(full) : form.amount;
  // As in the old page, a refund must say which product it is for.
  const ready = form.reason && form.type && lineIds.length > 0 && shownAmount !== '' && !busy && verified;

  return (
    <s-section>
      <s-stack direction="block" gap="base">
        {list && <s-text>Still refundable on this order: £{moneyText(list.refundableMinor)}</s-text>}
        <s-checkbox label="REFUND" checked={open} onChange={(e) => { setOpen(e.currentTarget.checked); setError(null); }} />
        {!verified && <s-text color="subdued">Adding a refund needs a verified Shopify staff sign-in.</s-text>}
        {error && <s-banner tone="critical" dismissible onDismiss={() => setError(null)}>{error}</s-banner>}
        {open && (
          <s-stack direction="block" gap="base">
            <s-select label="Reason" value={form.reason} onChange={set('reason')}>
              <s-option value="">Select Reason</s-option>
              {REASON_OPTIONS.map((r) => <s-option key={r.code} value={r.code}>{r.label}</s-option>)}
            </s-select>
            <s-stack direction="block" gap="small-300">
              <s-text type="strong">Product(s) to refund</s-text>
              {lineIds.length === 0
                ? <s-text color="subdued">Select Refund on Which Product: tick the products in the Items table above.</s-text>
                : lineIds.map((lid) => <s-text key={lid}>• {titleOf(lid)}</s-text>)}
            </s-stack>
            <s-select label="Refund type" value={form.type} onChange={set('type')}>
              <s-option value="">Select Refund Type</s-option>
              <s-option value="part">Part Refund</s-option>
              <s-option value="full">Full Refund</s-option>
            </s-select>
            <s-text-field
              label="Amount (£)"
              value={shownAmount}
              readOnly={full !== null || undefined}
              onInput={set('amount')}
              details={
                full !== null ? (lineIds.length ? 'Worked out from the ticked products, after discount.' : 'Tick the products to refund first.')
                : form.type === 'full' ? 'The price of a ticked product could not be worked out. Enter the amount.'
                : form.type === 'part' ? 'Enter the amount to refund.' : undefined
              }
            />
            <s-text-area label="Reason notes" rows={3} value={form.notes} onInput={set('notes')} />
            <LegacyButton tone="navy" disabled={!ready || undefined} loading={busy || undefined} onClick={submit}>Add refund</LegacyButton>
          </s-stack>
        )}
        {list && list.requests.length > 0 && (
          <s-stack direction="block" gap="small">
            <s-text type="strong">Refund requests</s-text>
            {list.requests.map((r) => (
              <s-box key={r.id} padding="small" border="base" borderRadius="base">
                <s-stack direction="block" gap="small-300">
                  <s-text>{refundSummary(r.type, r.amountMinor, r.reason)}</s-text>
                  {r.lineIds.length > 0 && <s-text color="subdued">Products: {r.lineIds.map(titleOf).join(', ')}</s-text>}
                  {r.notes && <s-text color="subdued">{r.notes}</s-text>}
                  <s-text color="subdued">{r.status} · requested by {r.createdByName ?? 'staff'} on {when(r.createdAt)}</s-text>
                </s-stack>
              </s-box>
            ))}
          </s-stack>
        )}
        {slot}
      </s-stack>
    </s-section>
  );
}
