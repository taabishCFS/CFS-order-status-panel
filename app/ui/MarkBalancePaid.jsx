import { useEffect, useState } from 'react';
import LegacyButton from './LegacyButton.jsx';
import { callBackend } from './backend';
import { canMarkPaid, markBalancePaid } from './markPaid';

// The old red MARK BALANCE PAID button under Totals. It marks the order paid in Shopify; take the money in Shopify admin first.
// Shown only while a balance is owed and only to staff with the "Mark balance paid" permission. Shopify Payments orders need no button.
export default function MarkBalancePaid({ id, balance, reload, slot, setNotice }) {
  const [allowed, setAllowed] = useState(false);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    callBackend('api/whoami').then((r) => { if (live) setAllowed(canMarkPaid(r?.permissions)); }).catch(() => {});
    return () => { live = false; };
  }, []);
  if (!allowed || !balance || !(Number(balance.amount) > 0)) return slot ?? null;

  async function confirm() {
    setBusy(true);
    const res = await markBalancePaid(id);
    setBusy(false);
    setAsking(false);
    if (!res.ok) { setNotice({ tone: 'critical', text: res.message }); return; }
    setNotice({ tone: 'success', text: 'The balance is marked as paid in Shopify.' });
    await reload();
  }

  return (
    <s-stack direction="block" gap="small">
      {!asking && <LegacyButton tone="red" onClick={() => setAsking(true)}>Mark Balance Paid</LegacyButton>}
      {asking && (
        <s-banner tone="warning" heading={`Mark the £${Number(balance.amount).toFixed(2)} balance as paid?`}>
          This marks the order paid in Shopify. Do it only after the money has been taken.
          <s-button slot="primary-action" loading={busy || undefined} onClick={confirm}>Yes, mark paid</s-button>
          <s-button slot="secondary-actions" disabled={busy || undefined} onClick={() => setAsking(false)}>Cancel</s-button>
        </s-banner>
      )}
      {slot}
    </s-stack>
  );
}
