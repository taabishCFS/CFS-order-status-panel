import LegacyButton from './LegacyButton.jsx';
import { useEffect, useState } from 'react';
import { DASHBOARD_GROUPS } from './dashboard';
import { isReadOnly } from '../../extensions/cfs-order-status/src/readOnly';
import { fetchNewestOrders } from './testFetch';
import { loadDollarRate, rateText, saveDollarRate } from './settings';
import { useStaff } from './useStaff';

// Settings: the four screens that change how the app behaves, as cards (the same ones the Dashboard lists under Settings).
export default function SettingsPage() {
  const group = DASHBOARD_GROUPS.find((g) => g.heading === 'Settings');
  const staff = useStaff();
  const canWrite = Boolean(staff);
  const [rate, setRate] = useState('');
  const [saved, setSaved] = useState(null); // the rate the server holds
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);
  const [fetching, setFetching] = useState(false);
  const [fetchNotice, setFetchNotice] = useState(null);

  useEffect(() => {
    let live = true;
    loadDollarRate().then((r) => {
      if (!live) return;
      if (r.ok) { setSaved(r.rate); setRate(String(r.rate)); } else setNotice({ tone: 'critical', text: r.message });
    });
    return () => { live = false; };
  }, []);

  async function fetchOrders() {
    setFetching(true);
    setFetchNotice(null);
    const r = await fetchNewestOrders(2);
    setFetching(false);
    setFetchNotice(r.ok ? { tone: 'success', text: `Copied ${r.count} order${r.count === 1 ? '' : 's'} from this store. Nothing was changed in Shopify.` } : { tone: 'critical', text: r.message });
  }

  async function save() {
    setBusy(true);
    setNotice(null);
    const r = await saveDollarRate(rate);
    setBusy(false);
    if (!r.ok) { setNotice({ tone: 'critical', text: r.message }); return; }
    setSaved(r.rate);
    setRate(String(r.rate));
    setNotice({ tone: 'success', text: `Saved. ${rateText(r.rate)}. Container costs added or imported from now on use this rate; items already saved keep the cost they have.` });
  }

  return (
    <s-page inlineSize="large" heading="Settings">
      <s-section>
        <s-grid gridTemplateColumns="repeat(auto-fit, minmax(260px, 1fr))" gap="base">
          {group.items.map((item) => (
            <s-clickable key={item.href} href={item.href} accessibilityLabel={`${item.title}: ${item.description}`} border="base" borderRadius="large" padding="base">
              <s-stack gap="small-200">
                <s-stack direction="inline" gap="small" alignItems="center">
                  <s-icon type={item.icon} />
                  <s-heading>{item.title}</s-heading>
                </s-stack>
                <s-text color="subdued">{item.description}</s-text>
              </s-stack>
            </s-clickable>
          ))}
        </s-grid>
      </s-section>
      {isReadOnly() && (
        <s-section heading="Test store: fetch orders">
          <s-stack gap="base">
            <s-text>This store is read-only. Press the button to copy its 10 newest orders into the app so you can try them. The app only reads from the store; nothing you do here is sent back to it.</s-text>
            {fetchNotice && <s-banner tone={fetchNotice.tone}>{fetchNotice.text}</s-banner>}
            <LegacyButton tone="navy" onClick={fetchOrders} disabled={!canWrite || undefined} loading={fetching || undefined}>Fetch 10 newest orders</LegacyButton>
          </s-stack>
        </s-section>
      )}
      <s-section heading="Dollar rate">
        <s-stack gap="base">
          <s-text>Container costs arrive in dollars. The pound cost of an item is its dollar cost divided by this rate (for example $48.71 at 1.3 is about £37.47). It starts at 1.3.</s-text>
          {notice && <s-banner tone={notice.tone}>{notice.text}</s-banner>}
          <s-stack direction="inline" gap="base" alignItems="end">
            <s-text-field label="Dollars to the pound" value={rate} onInput={(e) => setRate(e.currentTarget.value)} />
            <LegacyButton tone="navy" onClick={save} disabled={!canWrite || saved === null || rate.trim() === String(saved) || undefined} loading={busy || undefined}>Save rate</LegacyButton>
          </s-stack>
        </s-stack>
      </s-section>
    </s-page>
  );
}
