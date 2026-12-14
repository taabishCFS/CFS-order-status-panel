import { useState } from 'react';
import LegacyButton from './LegacyButton.jsx';
import { conditionLabel, conditionOptions, delayRefundMinor, delayRefundPercent } from '../../extensions/cfs-order-status/src/conditions';
import { applyCondition, applyExpectedDate, applyRefundRequest } from '../../extensions/cfs-order-status/src/detailState';
import ExpectedEmailPreview from './ExpectedEmailPreview.jsx';
import { addRefund, moneyText, refundSummary } from './refunds';

const ROW = { display: 'grid', gridTemplateColumns: 'minmax(90px, auto) minmax(0, 1fr) minmax(0, 1fr) auto', gap: 10, alignItems: 'center' };

// The old page's "Expected date & customer update" box: date and condition on one row, EMAIL, SAVE and the history link below.
export default function ExpectedDateSection({ id, orderId, detail, verified, picked, writer, setNotice, history }) {
  const { ready, saving, write } = writer;
  const [date, setDate] = useState('');
  const [condition, setCondition] = useState(detail.state.condition?.value ?? '');
  const [conditionError, setConditionError] = useState(null);
  const [saveError, setSaveError] = useState(null);
  // The save state is shared by every section of the order page, so only the button pressed here shows loading.
  const [action, setAction] = useState(null);
  const track = (name, fn) => async () => { setAction(name); try { await fn(); } finally { setAction(null); } };
  const fullyPaid = detail.breakdown.balance !== null && Number(detail.breakdown.balance.amount) === 0;
  const percent = delayRefundPercent(condition);
  const conditionChanged = condition !== '' && condition !== (detail.state.condition?.value ?? '');

  // A 50% or 75% condition first asks for the refund; if that is refused nothing is changed.
  const saveCondition = async () => {
    setConditionError(null);
    let refund = null;
    if (percent) {
      const total = Math.round(Number(detail.totals.total?.amount ?? '0') * 100);
      const res = await addRefund(id, { clientKey: `${orderId}:${condition}:${detail.state.history.length}`, reason: 'DelayRefund', type: 'part', amount: moneyText(delayRefundMinor(total, percent)), lineIds: [], notes: `Update conditions: ${conditionLabel(condition)}` });
      if (!res.ok) { setConditionError(res.message); return; }
      refund = res.request;
    }
    await writer.write((state, meta) => {
      const next = applyCondition(state, { value: condition, ...meta });
      return refund ? applyRefundRequest(next, { ...meta, entryId: `${meta.entryId}-refund`, summary: refundSummary(refund.type, refund.amountMinor, refund.reason), notes: `Update conditions: ${conditionLabel(condition)}` }) : next;
    });
  };

  // The old page's two messages when SAVE is pressed too early.
  const saveDate = async () => {
    setSaveError(null);
    if (picked.length === 0) { setSaveError('Please Select a Record(s) to Action.'); return; }
    if (!date) { setSaveError('Select Expected Date.'); return; }
    if (await write((state, meta) => applyExpectedDate(state, { lineIds: picked, date, ...meta }))) setDate('');
  };

  // The email uses the dates and statuses saved on every item of the order.
  const emailLines = detail.lines.map((l) => ({ id: l.id, statusId: detail.state.lines[l.id]?.statusId ?? null, expectedDate: detail.state.expected?.[l.id]?.date ?? null }));

  return (
    <>
      <div style={ROW}>
        <span>Expected Date</span>
        <s-date-field label="Expected date" labelAccessibilityVisibility="exclusive" value={date} onChange={(e) => { setDate(e.currentTarget.value); setSaveError(null); }} />
        <s-select label="Update conditions" labelAccessibilityVisibility="exclusive" value={condition} onChange={(e) => { setCondition(e.currentTarget.value); setConditionError(null); }}>
          <s-option value="">-- Update Conditions --</s-option>
          {conditionOptions(fullyPaid).map((o) => <s-option key={o.value} value={o.value}>{o.label}</s-option>)}
        </s-select>
        <LegacyButton tone="navy" disabled={!ready || !conditionChanged || (percent && !verified) || undefined} loading={(saving && action === 'condition') || undefined} onClick={track('condition', saveCondition)}>GO</LegacyButton>
      </div>
      <div style={{ ...ROW, borderTop: '1px solid #e3e6ea', paddingTop: 8 }}>
        <span><ExpectedEmailPreview id={id} condition={detail.state.condition?.value ?? ''} lines={emailLines} disabled={!verified || conditionChanged} onSent={setNotice} /></span>
        <span><LegacyButton tone="navy" disabled={!ready || undefined} loading={(saving && action === 'date') || undefined} onClick={track('date', saveDate)}>SAVE</LegacyButton></span>
        <span style={{ gridColumn: 'span 2' }}>{history}</span>
      </div>
      {saveError && <s-banner tone="critical" dismissible onDismiss={() => setSaveError(null)}>{saveError}</s-banner>}
      {percent && conditionChanged && <s-text color="subdued">GO also adds a {percent}% refund request for £{moneyText(delayRefundMinor(Math.round(Number(detail.totals.total?.amount ?? '0') * 100), percent))} (reason: Delay Refund).</s-text>}
      {conditionError && <s-banner tone="critical" dismissible onDismiss={() => setConditionError(null)}>{conditionError}</s-banner>}
      {percent && !verified && <s-text color="subdued">A refund condition needs a verified Shopify staff sign-in.</s-text>}
      {conditionChanged && <s-text color="subdued">Press GO before EMAIL: the email uses the saved condition.</s-text>}
    </>
  );
}
