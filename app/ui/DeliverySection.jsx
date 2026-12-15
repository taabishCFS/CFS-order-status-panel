import LegacyButton from './LegacyButton.jsx';
import { useState } from 'react';
import { applyDelivery } from '../../extensions/cfs-order-status/src/detailState';
import EmailTick, { sendAfterSave } from './EmailTick.jsx';
import { emailRequest } from './emails';

// Records that the customer confirmed or declined the delivery for the ticked items.
// "Not Confirm" can email the legacy delivery-update message. The confirmation email needs a booked
// delivery date, which this app does not hold yet, so "Confirm" never emails.
// `bar` shows only the two legacy buttons (and the email tick) in a row, for the bar under the items table.
export default function DeliverySection({ orderId, picked, writer, setNotice, emails, bar = false }) {
  const { ready, saving, write } = writer;
  // The save state is shared by every section of the order page, so only the button pressed here shows loading.
  const [mine, setMine] = useState(false);
  const track = (fn) => async (...args) => { setMine(true); try { await fn(...args); } finally { setMine(false); } };
  const [emailIt, setEmailIt] = useState(false);
  const run = async (outcome) => {
    let changeId = '';
    const ok = await write((state, meta) => {
      changeId = meta.entryId;
      return applyDelivery(state, { lineIds: picked, outcome, ...meta });
    });
    if (ok && !(outcome === 'declined' && emailIt)) setNotice?.({ tone: 'success', text: `${outcome === 'declined' ? 'Delivery not confirmed' : 'Delivery confirmed'} saved for ${picked.length} item${picked.length === 1 ? '' : 's'}.` });
    if (ok && outcome === 'declined' && emailIt) {
      await sendAfterSave({ body: emailRequest({ orderId, templateKey: 'delivery.update', lineIds: picked, changeId }), setNotice, emails });
    }
    if (ok) setEmailIt(false);
  };
  const off = !ready || picked.length === 0 || undefined;

  if (bar) {
    return (
      <>
        <button type="button" className="cfs-btn cfs-navy" disabled={off} onClick={track(() => run('confirmed'))}>{saving && mine ? 'Saving…' : 'Delivery Confirm'}</button>
        <button type="button" className="cfs-btn cfs-red" disabled={off} onClick={track(() => run('declined'))}>Delivery Not Confirm</button>
        <EmailTick emails={emails} checked={emailIt} onChange={setEmailIt} />
      </>
    );
  }

  return (
    <s-section heading="Delivery confirmation">
      <s-stack direction="block" gap="base">
        <s-text>Record the customer's answer for the ticked items.</s-text>
        <EmailTick emails={emails} checked={emailIt} onChange={setEmailIt} />
        <s-text>Only "Delivery Not Confirm" can send an email (the delivery update). Confirming never emails.</s-text>
        {picked.length === 0 && <s-text>Tick at least one item in the table first.</s-text>}
        <s-stack direction="inline" gap="small">
          <LegacyButton tone="navy" disabled={off} loading={(saving && mine) || undefined} onClick={track(() => run('confirmed'))}>Delivery Confirm</LegacyButton>
          <LegacyButton tone="navy" disabled={off} onClick={track(() => run('declined'))}>Delivery Not Confirm</LegacyButton>
        </s-stack>
      </s-stack>
    </s-section>
  );
}
