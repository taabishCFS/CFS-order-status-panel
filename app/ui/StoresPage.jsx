import { useEffect, useState } from 'react';
import LegacyButton from './LegacyButton.jsx';
import { addSiteRow, lastOrderText, loadStores, quietStores, saveStoreRow } from './stores';
import { useStaff } from './useStaff';

const ADDRESS = /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/i;

// Stores: every Shopify store the app works with. The hub is the store the team works from; it shows the orders of every linked store.
export default function StoresPage() {
  const staff = useStaff();
  const canWrite = Boolean(staff);
  const [stores, setStores] = useState(null);
  const [sites, setSites] = useState([]);
  const [names, setNames] = useState({}); // shop -> typed name
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(null); // `${shop}|${field}`
  const [removing, setRemoving] = useState(null); // the shop waiting for "Yes, remove"
  const [add, setAdd] = useState({ shop: '', name: '', siteCode: '' });
  const [newSite, setNewSite] = useState({ code: '', name: '', domain: '' });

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
    if (!r.ok) { setNotice({ tone: 'critical', text: r.message }); return false; }
    take(r.stores);
    setNotice({ tone: 'success', text: typeof done === 'function' ? done(r) : done });
    return true;
  }

  const addAddress = add.shop.trim().toLowerCase();
  const addOk = ADDRESS.test(addAddress);
  async function addStore() {
    const ok = await save(addAddress, 'add', { linked: true, ...(add.name.trim() ? { name: add.name.trim() } : {}), ...(add.siteCode ? { siteCode: add.siteCode } : {}) }, `Added ${addAddress}. Its orders show here once the app is installed on it.`);
    if (ok) setAdd({ shop: '', name: '', siteCode: '' });
  }

  async function addNewSite() {
    setBusy('site|add');
    setNotice(null);
    const r = await addSiteRow({ code: newSite.code.trim(), name: newSite.name.trim(), domain: newSite.domain.trim() });
    setBusy(null);
    if (!r.ok) { setNotice({ tone: 'critical', text: r.message }); return; }
    take(r.stores);
    setSites(r.sites);
    setNewSite({ code: '', name: '', domain: '' });
    setNotice({ tone: 'success', text: `Added the site ${r.code}. Set its phone and logo on Settings > Brand details, then choose it as a store's Site above.` });
  }

  const linked = (stores ?? []).filter((s) => s.linked);
  const others = (stores ?? []).filter((s) => !s.linked);
  const install = (s) => (s.installed ? <s-badge tone="success">Installed</s-badge> : <s-badge tone="warning">App not installed</s-badge>);

  return (
    <s-page inlineSize="large" heading="Stores">
      <s-section heading="Linked stores">
        <s-stack gap="base">
          <s-text>The <strong>hub</strong> is the store the team works from: its lists show the orders of every linked store, mixed together, each with its site and order number. The site is given to an order that has no site tag. Link a store here, then install the app on it in Shopify: its orders arrive once it is installed.</s-text>
          {notice && <s-banner tone={notice.tone}>{notice.text}</s-banner>}
          {stores !== null && quietStores(stores).length > 0 && (
            <s-banner tone="warning" heading="A store has gone quiet">
              {quietStores(stores).map((s) => `${s.name}: last order ${lastOrderText(s.lastOrderAt).toLowerCase()}`).join('. ')}. If it should be getting orders, its order webhooks may have stopped: check Render's logs and the store's webhooks.
            </s-banner>
          )}
          {stores === null && !notice && <s-text color="subdued">Loading…</s-text>}
          {stores !== null && linked.length === 0 && <s-text color="subdued">No linked stores yet.</s-text>}
          {linked.map((s) => (
            <div key={s.shop} style={{ border: '1px solid #dcdcdc', borderRadius: 8, padding: '14px 16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
                <strong>{s.name}</strong>
                <span style={{ color: '#6b6b6b' }}>{s.shop}</span>
                {s.isHub && <s-badge tone="success">Hub</s-badge>}
                {install(s)}
                {s.readOnly ? <s-badge tone="warning">Read-only (set on Render)</s-badge> : <s-badge>Changes allowed</s-badge>}
              </div>
              <div style={{ color: '#6b6b6b', fontSize: 13, marginBottom: 10 }}>{s.orders} order{s.orders === 1 ? '' : 's'} · last order: {lastOrderText(s.lastOrderAt)}</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 190px), 1fr))', gap: 12, alignItems: 'end' }}>
                <s-text-field label="Name" value={names[s.shop] ?? ''} onInput={(e) => setNames((n) => ({ ...n, [s.shop]: e.currentTarget.value }))} />
                <LegacyButton tone="navy" onClick={() => save(s.shop, 'name', { name: names[s.shop] }, `Saved the name of ${s.shop}.`)} disabled={!canWrite || (names[s.shop] ?? '').trim() === s.name || undefined} loading={busy === `${s.shop}|name` || undefined}>Save name</LegacyButton>
                <s-select label="Site" value={s.siteCode ?? ''} onChange={(e) => save(s.shop, 'site', { siteCode: e.currentTarget.value }, `Saved the site of ${s.shop}.`)}>
                  <s-option value="">Not set</s-option>
                  {sites.map((c) => <s-option key={c} value={c}>{c}</s-option>)}
                </s-select>
                {!s.isHub && <LegacyButton tone="navy" onClick={() => save(s.shop, 'hub', { isHub: true }, (r) => `${s.name} is now the hub. The previous hub, if any, is a sister store.${r.setup ? ` ${r.setup.moved} saved setup record${r.setup.moved === 1 ? '' : 's'} moved across${r.setup.kept ? `; ${r.setup.kept} already existed here and were kept` : ''}.` : ''}`)} disabled={!canWrite || undefined} loading={busy === `${s.shop}|hub` || undefined}>Make this the hub</LegacyButton>}
                {!s.isHub && removing !== s.shop && <LegacyButton tone="red" onClick={() => setRemoving(s.shop)} disabled={!canWrite || undefined}>Remove</LegacyButton>}
              </div>
              {removing === s.shop && (
                <s-banner tone="warning" heading={`Remove ${s.name}?`}>
                  Its orders stay saved but stop showing in the hub's lists. You can link it again later.
                  <s-button slot="primary-action" onClick={async () => { await save(s.shop, 'remove', { linked: false }, `Removed ${s.name}. Its orders are no longer shown in the hub.`); setRemoving(null); }}>Yes, remove</s-button>
                  <s-button slot="secondary-actions" onClick={() => setRemoving(null)}>Cancel</s-button>
                </s-banner>
              )}
            </div>
          ))}
        </s-stack>
      </s-section>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 420px), 1fr))', gap: 16, alignItems: 'start' }}>
      <s-section heading="Add a store">
        <s-stack gap="base">
          <s-text>Type the store's Shopify address (it ends in .myshopify.com). Linking does not give the app access by itself: install the app on that store in Shopify too.</s-text>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 190px), 1fr))', gap: 12, alignItems: 'end' }}>
            <s-text-field label="Store address" placeholder="example.myshopify.com" value={add.shop} onInput={(e) => setAdd((a) => ({ ...a, shop: e.currentTarget.value }))} />
            <s-text-field label="Name (optional)" value={add.name} onInput={(e) => setAdd((a) => ({ ...a, name: e.currentTarget.value }))} />
            <s-select label="Site" value={add.siteCode} onChange={(e) => setAdd((a) => ({ ...a, siteCode: e.currentTarget.value }))}>
              <s-option value="">Not set</s-option>
              {sites.map((c) => <s-option key={c} value={c}>{c}</s-option>)}
            </s-select>
            <LegacyButton tone="navy" onClick={addStore} disabled={!canWrite || !addOk || undefined} loading={busy === `${addAddress}|add` || undefined}>Add store</LegacyButton>
          </div>
          {add.shop.trim() !== '' && !addOk && <s-text color="subdued">That is not a store address yet: it must end in .myshopify.com.</s-text>}
        </s-stack>
      </s-section>

      <s-section heading="Add a site">
        <s-stack gap="base">
          <s-text>A site is a brand of shop: it gives its orders their mark and order-number prefix, and its emails their own name, addresses and sender names. The usual six already exist. Add one here for a new store or brand, then choose it as that store's Site. Its email details are made from the website address; set its phone and logo on Settings &gt; Brand details.</s-text>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 190px), 1fr))', gap: 12, alignItems: 'end' }}>
            <s-text-field label="Site code (2 to 12 letters or numbers)" placeholder="CFSNEW" value={newSite.code} onInput={(e) => setNewSite((a) => ({ ...a, code: e.currentTarget.value }))} />
            <s-text-field label="Name" placeholder="Urban Deco" value={newSite.name} onInput={(e) => setNewSite((a) => ({ ...a, name: e.currentTarget.value }))} />
            <s-text-field label="Website address" placeholder="urbandeco.co.uk" value={newSite.domain} onInput={(e) => setNewSite((a) => ({ ...a, domain: e.currentTarget.value }))} />
            <LegacyButton tone="navy" onClick={addNewSite} disabled={!canWrite || !newSite.code.trim() || !newSite.name.trim() || !newSite.domain.trim() || undefined} loading={busy === 'site|add' || undefined}>Add site</LegacyButton>
          </div>
        </s-stack>
      </s-section>

      </div>

      {others.length > 0 && (
        <s-section heading="Not linked">
          <s-stack gap="base">
            <s-text>Stores the app has seen that are not shown in the hub. Their orders stay saved.</s-text>
            {others.map((s) => (
              <div key={s.shop} style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', border: '1px solid #dcdcdc', borderRadius: 8, padding: '10px 14px' }}>
                <strong>{s.name}</strong>
                <span style={{ color: '#6b6b6b' }}>{s.shop}</span>
                {install(s)}
                <span style={{ color: '#6b6b6b', fontSize: 13 }}>{s.orders} order{s.orders === 1 ? '' : 's'}</span>
                <span style={{ flex: 1 }} />
                <LegacyButton tone="navy" onClick={() => save(s.shop, 'link', { linked: true }, `Linked ${s.name}.`)} disabled={!canWrite || undefined} loading={busy === `${s.shop}|link` || undefined}>Link</LegacyButton>
              </div>
            ))}
          </s-stack>
        </s-section>
      )}
    </s-page>
  );
}
