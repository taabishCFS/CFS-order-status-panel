import { useState } from 'react';
import LegacyButton from './LegacyButton.jsx';
import { conditionLabel, conditionOptions, delayRefundMinor, delayRefundPercent } from '../../extensions/cfs-order-status/src/conditions';
import { applyCondition, applyExpectedDate, applyRefundRequest } from '../../extensions/cfs-order-status/src/detailState';
import ExpectedEmailPreview from './ExpectedEmailPreview.jsx';
import { addRefund, moneyText, refundSummary } from './refunds';

// Sets or clears the expected date on the ticked items. EMAIL opens a preview of the update email, like the old page.
export default function ExpectedDateSection({ id, orderId, detail, verified, picked, writer, setNotice }) {
  const { ready, saving, write } = writer;
  const [date, setDate] = useState('');
  const [condition, setCondition] = useState(detail.state.condition?.value ?? '');
  const [conditionError, setConditionError] = useState(null);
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

  const run = async (value) => {
    const ok = await write((state, meta) => applyExpectedDate(state, { lineIds: picked, date: value, ...meta }));
    if (ok) setDate('');
  };

  // The email uses the dates and statuses saved on every item of the order.
  const emailLines = detail.lines.map((l) => ({ id: l.id, statusId: detail.state.lines[l.id]?.statusId ?? null, expectedDate: detail.state.expected?.[l.id]?.date ?? null }));

  return (
    <s-section heading="Expected date">
      <s-stack direction="block" gap="base">
        <s-stack direction="block" gap="small">
          <s-select label="Update conditions" value={condition} onChange={(e) => { setCondition(e.currentTarget.value); setConditionError(null); }}>
            <s-option value="">-- Update Conditions --</s-option>
            {conditionOptions(fullyPaid).map((o) => <s-option key={o.value} value={o.value}>{o.label}</s-option>)}
          </s-select>
          {percent && <s-text color="subdued">Saving this also adds a {percent}% refund request for £{moneyText(delayRefundMinor(Math.round(Number(detail.totals.total?.amount ?? '0') * 100), percent))} (reason: Delay Refund).</s-text>}
          {conditionError && <s-banner tone="critical" dismissible onDismiss={() => setConditionError(null)}>{conditionError}</s-banner>}
          {percent && !verified && <s-text color="subdued">A refund condition needs a verified Shopify staff sign-in.</s-text>}
          <LegacyButton tone="navy" disabled={!ready || !conditionChanged || (percent && !verified) || undefined} loading={(saving && action === 'condition') || undefined} onClick={track('condition', saveCondition)}>Save condition</LegacyButton>
        </s-stack>
        <s-divider />
        <s-date-field label="Expected date" value={date} onChange={(e) => setDate(e.currentTarget.value)} />
        {picked.length === 0 && <s-text>Tick at least one item in the table first.</s-text>}
        {conditionChanged && <s-text color="subdued">Save the condition before emailing: the email uses the saved one.</s-text>}
        <s-stack direction="inline" gap="small">
          <LegacyButton tone="navy" disabled={!ready || picked.length === 0 || !date || undefined} loading={(saving && action === 'date') || undefined} onClick={track('date', () => run(date))}>Save date</LegacyButton>
          <LegacyButton tone="grey" disabled={!ready || picked.length === 0 || undefined} onClick={() => run(null)}>Clear date</LegacyButton>
          <ExpectedEmailPreview id={id} condition={detail.state.condition?.value ?? ''} lines={emailLines} disabled={!verified || conditionChanged} onSent={setNotice} />
        </s-stack>
      </s-stack>
    </s-section>
  );
}
