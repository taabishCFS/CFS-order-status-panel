import { useState } from 'react';
import LegacyButton from './LegacyButton.jsx';
import { applyTracking } from '../../extensions/cfs-order-status/src/detailState';
import EmailTick, { sendAfterSave } from './EmailTick.jsx';
import { emailRequest } from './emails';

// Courier tracking number. "Save" records it; with the email tick on it is also sent to the customer.
export default function TrackingSection({ orderId, detail, writer, setNotice, emails, slot }) {
  const { ready, saving, write } = writer;
  // The save state is shared by every section of the order page, so only the button pressed here shows loading.
  const [mine, setMine] = useState(false);
  const track = (fn) => async (...args) => { setMine(true); try { await fn(...args); } finally { setMine(false); } };
  const [number, setNumber] = useState('');
  const [emailIt, setEmailIt] = useState(false);
  const current = detail.state.tracking;

  const run = async () => {
    let changeId = '';
    const trimmed = number.trim();
    const ok = await write((state, meta) => {
      changeId = meta.entryId;
      return applyTracking(state, { number: trimmed, ...meta });
    });
    if (!ok) return;
    if (!emailIt) setNotice?.({ tone: 'success', text: 'Tracking number saved.' });
    if (emailIt) {
      await sendAfterSave({ body: emailRequest({ orderId, templateKey: 'tracking', lineIds: detail.lines.map((l) => l.id), extras: { trackingNumber: trimmed }, changeId }), setNotice, emails });
    }
    setNumber('');
    setEmailIt(false);
  };

  return (
    <s-section>
      <s-stack direction="block" gap="base">
        {current && <s-text>Current tracking number: {current.number} (saved by {current.by.name} on {new Date(current.at).toLocaleString('en-GB')})</s-text>}
        <s-text-field label="Tracking number" value={number} onInput={(e) => setNumber(e.currentTarget.value)} />
        <EmailTick emails={emails} checked={emailIt} onChange={setEmailIt} />
        <LegacyButton tone={emailIt ? 'red' : 'navy'} disabled={!ready || !number.trim() || undefined} loading={(saving && mine) || undefined} onClick={track(run)}>{emailIt ? 'Save and email' : 'Save'}</LegacyButton>
        {slot}
      </s-stack>
    </s-section>
  );
}
