import LegacyButton from './LegacyButton.jsx';
import { useState } from 'react';
import { addToPayList } from './paySupplier';

// "Add To Accounts" (legacy): puts the ticked items on the signed-in staff member's Supplier Payments list.
// `bar` shows only the legacy button, for the bar under the items table.
export default function AccountsSection({ picked, setNotice, bar = false }) {
  const [busy, setBusy] = useState(false);
  async function add() {
    setBusy(true);
    const res = await addToPayList(picked);
    setBusy(false);
    if (!res.ok) { setNotice({ tone: 'critical', text: res.message }); return; }
    const added = res.data.added ?? 0;
    const already = res.data.already ?? 0;
    const extra = already ? ` ${already} ${already === 1 ? 'was' : 'were'} already on a Supplier Payments list.` : '';
    setNotice({ tone: added ? 'success' : 'warning', text: `${added} item${added === 1 ? '' : 's'} added to your Supplier Payments list.${extra}` });
  }
  if (bar) return <button type="button" className="cfs-btn cfs-amber" disabled={picked.length === 0 || busy} onClick={add}>{busy ? 'Adding…' : 'Add To Accounts'}</button>;
  return (
    <s-section heading="Accounts">
      <s-stack direction="block" gap="base">
        <s-text>Put the ticked items on your Supplier Payments list (Accounts menu), to pay the supplier from there.</s-text>
        {picked.length === 0 && <s-text>Tick at least one item in the table first.</s-text>}
        <s-stack direction="inline" gap="small">
          <LegacyButton tone="navy" disabled={picked.length === 0 || busy || undefined} loading={busy || undefined} onClick={add}>Add To Accounts</LegacyButton>
          <LegacyButton tone="grey" href="/supplier-payments">Open Supplier Payments</LegacyButton>
        </s-stack>
      </s-stack>
    </s-section>
  );
}
