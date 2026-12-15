import { useState } from 'react';
import LegacyButton from './LegacyButton.jsx';
import { sendBalanceReminder } from './balanceReminder';

// "Send balance reminder" (old order page): emails the customer the Gentle Reminder: Balance Payment with Shopify's pay link.
// Shown only while the order owes money. The same email also goes out by itself for Instock orders (daily job).
export default function BalanceReminderSection({ id, balance, verified, emails, setNotice, slot }) {
  const [busy, setBusy] = useState(false);
  if (!balance || !(Number(balance.amount) > 0)) return null;

  async function send() {
    setBusy(true);
    const res = await sendBalanceReminder(id);
    setBusy(false);
    if (!res.ok) { setNotice?.({ tone: 'critical', text: res.message }); return; }
    setNotice?.({ tone: 'success', text: res.payLink ? 'Balance reminder queued for the customer, with Shopify\'s pay link. See the Emails list.' : 'Balance reminder queued, but Shopify gave no pay link, so it asks the customer to contact us. See the Emails list.' });
    await emails?.reload();
    setTimeout(() => emails?.reload(), 4000);
  }

  return (
    <s-section heading="Balance reminder">
      <s-stack direction="block" gap="small">
        {!verified && <s-banner tone="warning">Sending this needs a verified Shopify staff sign-in.</s-banner>}
        <s-text>Balance to pay: <strong>£{Number(balance.amount).toFixed(2)}</strong></s-text>
        <LegacyButton tone="navy" disabled={!verified || undefined} loading={busy || undefined} onClick={send}>Send balance reminder</LegacyButton>
        <s-text color="subdued">Emails the customer a gentle reminder with Shopify's payment link. Copies go to customer service and the admin.</s-text>
        {slot}
      </s-stack>
    </s-section>
  );
}
