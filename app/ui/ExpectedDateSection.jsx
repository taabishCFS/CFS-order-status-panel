import { useState } from 'react';
import LegacyButton from './LegacyButton.jsx';
import { conditionLabel, conditionOptions } from '../../extensions/cfs-order-status/src/conditions';
import { applyCondition, applyExpectedDate } from '../../extensions/cfs-order-status/src/detailState';
import ExpectedEmailPreview from './ExpectedEmailPreview.jsx';

const ROW = { display: 'grid', gridTemplateColumns: 'minmax(90px, auto) minmax(0, 1fr) minmax(0, 1fr) auto', gap: 10, alignItems: 'center' };

// The old page's "Expected date & customer update" box: date and condition on one row, EMAIL, SAVE and the history link below.
export default function ExpectedDateSection({ id, orderId, detail, verified, picked, writer, setNotice, history, slot }) {
  const { ready, saving, write } = writer;
  const [date, setDate] = useState('');
  const [condition, setCondition] = useState(detail.state.condition?.value ?? '');
  const [saveError, setSaveError] = useState(null);
  // The save state is shared by every section of the order page, so only the button pressed here shows loading.
  const [action, setAction] = useState(null);
  const track = (name, fn) => async () => { setAction(name); try { await fn(); } finally { setAction(null); } };
  const fullyPaid = detail.breakdown.balance !== null && Number(detail.breakdown.balance.amount) === 0;
  const conditionChanged = condition !== '' && condition !== (detail.state.condition?.value ?? '');

  // GO saves the condition only, as the old page did. A refund is asked for later, with Add Refund in the Payment & Refund box,
  // once the customer has confirmed.
  const saveCondition = async () => {
    if (await writer.write((state, meta) => applyCondition(state, { value: condition, ...meta }))) setNotice?.({ tone: 'success', text: `Update condition saved: ${conditionLabel(condition)}.` });
  };

  // The old page's two messages when SAVE is pressed too early.
  const saveDate = async () => {
    setSaveError(null);
    if (picked.length === 0) { setSaveError('Please Select a Record(s) to Action.'); return; }
    if (!date) { setSaveError('Select Expected Date.'); return; }
    if (await write((state, meta) => applyExpectedDate(state, { lineIds: picked, date, ...meta }))) {
      setNotice?.({ tone: 'success', text: `Expected date saved for ${picked.length} item${picked.length === 1 ? '' : 's'}.` });
      setDate('');
    }
  };

  // The email uses the dates and statuses saved on every item of the order.
  const emailLines = detail.lines.map((l) => ({ id: l.id, statusId: detail.state.lines[l.id]?.statusId ?? null, expectedDate: detail.state.expected?.[l.id]?.date ?? null }));

  return (
    <>
      <div style={ROW}>
        <span>Expected Date</span>
        <s-date-field label="Expected date" labelAccessibilityVisibility="exclusive" value={date} onChange={(e) => { setDate(e.currentTarget.value); setSaveError(null); }} />
        <s-select label="Update conditions" labelAccessibilityVisibility="exclusive" value={condition} onChange={(e) => { setCondition(e.currentTarget.value); }}>
          <s-option value="">-- Update Conditions --</s-option>
          {conditionOptions(fullyPaid).map((o) => <s-option key={o.value} value={o.value}>{o.label}</s-option>)}
        </s-select>
        <LegacyButton tone="navy" disabled={!ready || !conditionChanged || undefined} loading={(saving && action === 'condition') || undefined} onClick={track('condition', saveCondition)}>GO</LegacyButton>
      </div>
      <div style={{ ...ROW, borderTop: '1px solid #e3e6ea', paddingTop: 8 }}>
        <span><ExpectedEmailPreview id={id} condition={detail.state.condition?.value ?? ''} lines={emailLines} disabled={!verified || conditionChanged} onSent={setNotice} /></span>
        <span><LegacyButton tone="navy" disabled={!ready || undefined} loading={(saving && action === 'date') || undefined} onClick={track('date', saveDate)}>SAVE</LegacyButton></span>
        <span style={{ gridColumn: 'span 2' }}>{history}</span>
      </div>
      {saveError && <s-banner tone="critical" dismissible onDismiss={() => setSaveError(null)}>{saveError}</s-banner>}
      {conditionChanged && <s-text color="subdued">Press GO before EMAIL: the email uses the saved condition.</s-text>}
      {slot}
    </>
  );
}
