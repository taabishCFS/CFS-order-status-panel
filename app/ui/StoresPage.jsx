import { useEffect, useState } from 'react';
import LegacyButton from './LegacyButton.jsx';
import { lastOrderText, loadStores, saveStoreRow } from './stores';
import { useStaff } from './useStaff';

// Stores: every Shopify store the app works with. The hub is the store the team works from; it sees the orders of every other store.
export default function StoresPage() {
  const staff = useStaff();
  const canWrite = Boolean(staff);
  const [stores, setStores] = useState(null);
  const [sites, setSites] = useState([]);
  const [names, setNames] = useState({}); // shop -> typed name
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(null); // `${shop}|${field}`

  const take = (list) => { setStores(list); setNames(Object.fromEntries(list.map((s) => [s.shop, s.name]))); };

  useEffect(() => {
    let live = true;
    loadStores().then((r) => {
      if (!live) return;
      if (r.ok) { take(r.stores); setSites(r.sites); } else setNotice({ tone: 'critical', text: r.message });
    });
    return () => { live = false; };
  }, []);

  async function save(shop, field, change, done) {
    setBusy(`${shop}|${field}`);
    setNotice(null);
    const r = await saveStoreRow({ shop, ...change });
    setBusy(null);
    if (!r.ok) { setNotice({ tone: 'critical', text: r.message }); return; }
    take(r.stores);
    setNotice({ tone: 'success', text: done });
  }

  return (
    <s-page inlineSize="large" heading="Stores">
      <s-section>
        <s-stack gap="base">
          <s-text>Every Shopify store the app works with. The <strong>hub</strong> is the store the team works from: it can list the orders of all the other stores. The site is given to an order that has no site tag. A store appears here once the app is installed on it.</s-text>
          {notice && <s-banner tone={notice.tone}>{notice.text}</s-banner>}
          {stores === null && !notice && <s-text color="subdued">Loading…</s-text>}
          {stores !== null && stores.length === 0 && <s-text color="subdued">No stores yet.</s-text>}
          {(stores ?? []).map((s) => (
            <div key={s.shop} style={{ border: '1px solid #dcdcdc', borderRadius: 8, padding: '12px 14px', maxWidth: 820 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
                <strong>{s.name}</strong>
                <span style={{ color: '#6b6b6b' }}>{s.shop}</span>
                {s.isHub && <s-badge tone="success">Hub</s-badge>}
                {s.readOnly ? <s-badge tone="warning">Read-only (set on Render)</s-badge> : <s-badge>Changes allowed</s-badge>}
              </div>
              <div style={{ color: '#6b6b6b', fontSize: 13, marginBottom: 10 }}>{s.orders} order{s.orders === 1 ? '' : 's'} · last order: {lastOrderText(s.lastOrderAt)}</div>
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12, flexWrap: 'wrap' }}>
                <s-text-field label="Name" value={names[s.shop] ?? ''} onInput={(e) => setNames((n) => ({ ...n, [s.shop]: e.currentTarget.value }))} />
                <LegacyButton tone="navy" onClick={() => save(s.shop, 'name', { name: names[s.shop] }, `Saved the name of ${s.shop}.`)} disabled={!canWrite || (names[s.shop] ?? '').trim() === s.name || undefined} loading={busy === `${s.shop}|name` || undefined}>Save name</LegacyButton>
                <s-select label="Site" value={s.siteCode ?? ''} onChange={(e) => save(s.shop, 'site', { siteCode: e.currentTarget.value }, `Saved the site of ${s.shop}.`)}>
                  <s-option value="">Not set</s-option>
                  {sites.map((c) => <s-option key={c} value={c}>{c}</s-option>)}
                </s-select>
                {!s.isHub && <LegacyButton tone="navy" onClick={() => save(s.shop, 'hub', { isHub: true }, `${s.name} is now the hub. The previous hub, if any, is a sister store.`)} disabled={!canWrite || undefined} loading={busy === `${s.shop}|hub` || undefined}>Make this the hub</LegacyButton>}
              </div>
            </div>
          ))}
        </s-stack>
      </s-section>
    </s-page>
  );
}
