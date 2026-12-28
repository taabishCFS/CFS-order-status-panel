import LegacyButton from './LegacyButton.jsx';
import { useEffect, useState } from 'react';
import { DASHBOARD_GROUPS } from './dashboard';
import { isReadOnly } from '../../extensions/cfs-order-status/src/readOnly';
import { fetchNewestOrders } from './testFetch';
import { loadDollarRate, rateText, saveDollarRate } from './settings';
import { loadCompany, saveCompany } from './companyDetails';
import { loadStorePaymentNames, saveStorePaymentNames } from './storePayments';
import { addBrandSite, loadBrandEmails, makeDefaultSite, removeBrandSite, saveBrandEmail } from './brandEmails';
import { uploadSiteLogo } from './siteLogo';
import { forgetLogos } from './siteLogos';
import { loadNotifyEmails, saveNotifyEmails } from './notifyEmails';
import { loadTrustpilotAddresses, saveTrustpilotAddress } from './trustpilotAddresses';
import { copyBrandsFromHub, copyBrandsText, copyPermissionsFromHub, copyPermissionsText, loadStoreSetup, refreshBrands, saveDefaultSite } from './storeSetup';
import { useStaff } from './useStaff';

const GRID = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 420px), 1fr))', gap: 16, alignItems: 'start' };
const TP_ROW = { display: 'grid', gridTemplateColumns: '1fr 2fr 80px', gap: 12, alignItems: 'center', padding: '10px 14px' };

// One labelled address box with its Save button: the label sits above, and the box and button are centred on one row.
function AddressRow({ label, value, placeholder, onInput, onSave, disabled, loading }) {
  return (
    <div>
      <div style={{ fontSize: 13, marginBottom: 4 }}>{label}</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <div style={{ flex: 1 }}>
          <s-text-field label={label} labelAccessibilityVisibility="exclusive" value={value} placeholder={placeholder} onInput={onInput} />
        </div>
        <LegacyButton tone="navy" onClick={onSave} disabled={disabled} loading={loading}>Save</LegacyButton>
      </div>
    </div>
  );
}

const BRAND_FIELDS = [['serviceEmail', 'Customer service email'], ['deliveriesEmail', 'Deliveries email'], ['accountsEmail', 'Accounts email'], ['phone', 'Phone number'], ['fromName', 'Sender name (customer service emails)'], ['deliveriesFromName', 'Sender name (delivery emails)'], ['logoUrl', 'Logo address (filled in when you upload; you can also paste one)']];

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
  const [sites, setSites] = useState(null); // [{ code, name, address }] as saved
  const [drafts, setDrafts] = useState({}); // code -> typed address
  const [tpNotice, setTpNotice] = useState(null);
  const [tpBusy, setTpBusy] = useState(null); // the brand code being saved
  const [brands, setBrands] = useState(null); // [{ code, name, serviceEmail, deliveriesEmail, accountsEmail }] as saved
  const [brandDrafts, setBrandDrafts] = useState({}); // `${code}|${field}` -> typed address
  const [brandNotice, setBrandNotice] = useState(null);
  const [brandBusy, setBrandBusy] = useState(null);
  const [newSite, setNewSite] = useState({ code: '', name: '' });
  const [company, setCompany] = useState(null); // the company details being edited
  const [companyNotice, setCompanyNotice] = useState(null);
  const [companyBusy, setCompanyBusy] = useState(false);
  const [shopPay, setShopPay] = useState(null); // the shop payment names being edited, one per line
  const [shopPayNotice, setShopPayNotice] = useState(null);
  const [shopPayBusy, setShopPayBusy] = useState(false);
  const [removing, setRemoving] = useState(null); // the site code whose removal is waiting for a yes
  const [mails, setMails] = useState(null); // { containerAlertTo, balanceCopyTo } as saved (lists)
  const [mailDrafts, setMailDrafts] = useState({ containerAlertTo: '', balanceCopyTo: '', supplierTestTo: '' });
  const [mailNotice, setMailNotice] = useState(null);
  const [mailBusy, setMailBusy] = useState(null);
  const [setup, setSetup] = useState(null); // { defaultSite, sites, hub, brands } as saved
  const [siteDraft, setSiteDraft] = useState('');
  const [setupNotice, setSetupNotice] = useState(null);
  const [setupBusy, setSetupBusy] = useState(null); // 'site' | 'refresh' | 'brands' | 'permissions'

  useEffect(() => {
    let live = true;
    loadStoreSetup().then((r) => {
      if (!live) return;
      if (r.ok) { setSetup(r); setSiteDraft(r.defaultSite ?? ''); } else setSetupNotice({ tone: 'critical', text: r.message });
    });
    return () => { live = false; };
  }, []);

  async function runSetup(key, run, done) {
    setSetupBusy(key);
    setSetupNotice(null);
    const r = await run();
    setSetupBusy(null);
    setSetupNotice(r.ok ? { tone: 'success', text: done(r) } : { tone: 'critical', text: r.message });
    return r;
  }

  useEffect(() => {
    let live = true;
    loadDollarRate().then((r) => {
      if (!live) return;
      if (r.ok) { setSaved(r.rate); setRate(String(r.rate)); } else setNotice({ tone: 'critical', text: r.message });
    });
    return () => { live = false; };
  }, []);

  useEffect(() => {
    let live = true;
    loadTrustpilotAddresses().then((r) => {
      if (!live) return;
      if (r.ok) { setSites(r.sites); setDrafts(Object.fromEntries(r.sites.map((x) => [x.code, x.address]))); } else setTpNotice({ tone: 'critical', text: r.message });
    });
    return () => { live = false; };
  }, []);

  useEffect(() => {
    let live = true;
    loadNotifyEmails().then((r) => {
      if (!live) return;
      if (r.ok) { setMails(r.emails); setMailDrafts({ containerAlertTo: r.emails.containerAlertTo.join(', '), balanceCopyTo: r.emails.balanceCopyTo.join(', '), supplierTestTo: r.emails.supplierTestTo.join(', ') }); } else setMailNotice({ tone: 'critical', text: r.message });
    });
    return () => { live = false; };
  }, []);

  useEffect(() => {
    let live = true;
    loadBrandEmails().then((r) => {
      if (!live) return;
      if (r.ok) {
        setBrands(r.sites);
        setBrandDrafts(Object.fromEntries(r.sites.flatMap((x) => BRAND_FIELDS.map(([f]) => [`${x.code}|${f}`, x[f]]))));
      } else setBrandNotice({ tone: 'critical', text: r.message });
    });
    return () => { live = false; };
  }, []);

  useEffect(() => {
    let live = true;
    loadCompany().then((r) => { if (!live) return; if (r.ok) setCompany(r.company); else setCompanyNotice({ tone: 'critical', text: r.message }); });
    return () => { live = false; };
  }, []);
  useEffect(() => {
    let live = true;
    loadStorePaymentNames().then((r) => { if (!live) return; if (r.ok) setShopPay(r.names.join('\n')); else setShopPayNotice({ tone: 'critical', text: r.message }); });
    return () => { live = false; };
  }, []);
  async function saveShopPayments() {
    setShopPayBusy(true);
    setShopPayNotice(null);
    const r = await saveStorePaymentNames(shopPay.split('\n').map((x) => x.trim()).filter(Boolean));
    setShopPayBusy(false);
    if (!r.ok) { setShopPayNotice({ tone: 'critical', text: r.message }); return; }
    setShopPay(r.names.join('\n'));
    setShopPayNotice({ tone: 'success', text: 'Saved. The Store orders only filter and the shop sales in the reports use these names.' });
  }
  async function saveCompanyDetails() {
    setCompanyBusy(true);
    setCompanyNotice(null);
    const r = await saveCompany(company);
    setCompanyBusy(false);
    if (!r.ok) { setCompanyNotice({ tone: 'critical', text: r.message }); return; }
    setCompany(r.company);
    setCompanyNotice({ tone: 'success', text: 'Saved. New invoices, delivery notes and supplier order forms use these details.' });
  }

  // Reads the list of sites again (after one is added, removed or made the default).
  async function reloadSites() {
    const [b, t] = await Promise.all([loadBrandEmails(), loadTrustpilotAddresses()]);
    if (b.ok) { setBrands(b.sites); setBrandDrafts(Object.fromEntries(b.sites.flatMap((x) => BRAND_FIELDS.map(([f]) => [`${x.code}|${f}`, x[f]])))); }
    if (t.ok) { setSites(t.sites); setDrafts(Object.fromEntries(t.sites.map((x) => [x.code, x.address]))); }
    forgetLogos();
  }
  async function siteAction(key, call, text) {
    setBrandBusy(key);
    setBrandNotice(null);
    const r = await call();
    setBrandBusy(null);
    if (!r.ok) { setBrandNotice({ tone: 'critical', text: r.message }); return false; }
    await reloadSites();
    setBrandNotice({ tone: 'success', text: typeof text === 'function' ? text(r) : text });
    return true;
  }
  async function addSite() {
    const ok = await siteAction('add', () => addBrandSite(newSite.code, newSite.name), `Site ${newSite.code} added. It starts as a copy of the default site's details: change its emails, phone, names and logo below.`);
    if (ok) setNewSite({ code: '', name: '' });
  }

  async function saveBrand(code, field) {
    const k = `${code}|${field}`;
    setBrandBusy(k);
    setBrandNotice(null);
    const r = await saveBrandEmail(code, field, brandDrafts[k] ?? '');
    setBrandBusy(null);
    if (!r.ok) { setBrandNotice({ tone: 'critical', text: r.message }); return; }
    if (field === 'logoUrl') forgetLogos();
    setBrands((list) => list.map((x) => (x.code === code ? { ...x, [field]: r.address } : x)));
    setBrandDrafts((d) => ({ ...d, [k]: r.address }));
    setBrandNotice({ tone: 'success', text: `Saved for ${code}.` });
  }

  async function uploadLogo(code, event) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    const k = `${code}|logo`;
    setBrandBusy(k);
    setBrandNotice(null);
    const r = await uploadSiteLogo(code, file);
    setBrandBusy(null);
    try { input.value = ''; } catch { /* the input may be gone */ }
    if (!r.ok) { setBrandNotice({ tone: 'critical', text: r.message }); return; }
    forgetLogos();
    setBrands((list) => list.map((x) => (x.code === code ? { ...x, logoUrl: r.url } : x)));
    setBrandDrafts((d) => ({ ...d, [`${code}|logoUrl`]: r.url }));
    setBrandNotice({ tone: 'success', text: `Logo saved for ${code}. It is kept in Shopify Files.` });
  }

  async function saveMail(key) {
    setMailBusy(key);
    setMailNotice(null);
    const r = await saveNotifyEmails(key, mailDrafts[key] ?? '');
    setMailBusy(null);
    if (!r.ok) { setMailNotice({ tone: 'critical', text: r.message }); return; }
    setMails((m) => ({ ...m, [key]: r.list }));
    setMailDrafts((d) => ({ ...d, [key]: r.list.join(', ') }));
    setMailNotice({ tone: 'success', text: r.list.length ? 'Saved.' : 'Cleared. Nothing will be sent to this list until you add an address.' });
  }

  async function saveTrustpilot(code) {
    setTpBusy(code);
    setTpNotice(null);
    const r = await saveTrustpilotAddress(code, drafts[code] ?? '');
    setTpBusy(null);
    if (!r.ok) { setTpNotice({ tone: 'critical', text: r.message }); return; }
    setSites((list) => list.map((x) => (x.code === code ? { ...x, address: r.address } : x)));
    setDrafts((d) => ({ ...d, [code]: r.address }));
    setTpNotice({ tone: 'success', text: r.address ? `Saved the Trustpilot invitation address for ${code}.` : `Cleared the address for ${code}. It now uses the server address, if there is one.` });
  }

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
        <s-grid gridTemplateColumns="repeat(auto-fit, minmax(min(100%, 260px), 1fr))" gap="base">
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
      <div style={GRID}>
      <s-section heading="This store">
        <s-stack gap="base">
          <s-text>Which site (brand of shop) the orders of this store belong to. An order with a site tag keeps its tag; any other order gets this site. Orders already in the app are not changed.</s-text>
          {setupNotice && <s-banner tone={setupNotice.tone}>{setupNotice.text}</s-banner>}
          {setup === null && !setupNotice && <s-text color="subdued">Loading…</s-text>}
          {setup !== null && (
            <>
              <s-stack direction="inline" gap="base" alignItems="end">
                <s-select label="Default site for new orders" value={siteDraft} onChange={(e) => setSiteDraft(e.currentTarget.value)}>
                  <s-option value="">Not set</s-option>
                  {setup.sites.map((s) => <s-option key={s} value={s}>{s}</s-option>)}
                </s-select>
                <LegacyButton tone="navy" onClick={() => runSetup('site', () => saveDefaultSite(siteDraft), (r) => (r.site ? `Saved. New orders of this store are ${r.site}.` : 'Cleared. Orders without a site tag have no site.')).then((r) => r.ok && setSetup((s) => ({ ...s, defaultSite: r.site })))} disabled={!canWrite || siteDraft === (setup.defaultSite ?? '') || undefined} loading={setupBusy === 'site' || undefined}>Save site</LegacyButton>
              </s-stack>
              <s-text color="subdued">Brands in the lists come from this store's own products and orders ({setup.brands} now). The list refreshes by itself every few hours.</s-text>
              <s-stack direction="inline" gap="base">
                <LegacyButton tone="navy" onClick={() => runSetup('refresh', () => refreshBrands(), (r) => `Read ${r.vendors} brand${r.vendors === 1 ? '' : 's'} from this store's products.`).then((r) => r.ok && loadStoreSetup().then((x) => x.ok && setSetup(x)))} disabled={!canWrite || undefined} loading={setupBusy === 'refresh' || undefined}>Refresh brands</LegacyButton>
                {setup.hub && <LegacyButton tone="navy" onClick={() => runSetup('brands', () => copyBrandsFromHub(), copyBrandsText)} disabled={!canWrite || undefined} loading={setupBusy === 'brands' || undefined}>Copy brand settings from the hub store</LegacyButton>}
                {setup.hub && <LegacyButton tone="navy" onClick={() => runSetup('permissions', () => copyPermissionsFromHub(), copyPermissionsText)} disabled={!canWrite || undefined} loading={setupBusy === 'permissions' || undefined}>Copy permissions from the hub store</LegacyButton>}
              </s-stack>
              {setup.hub && <s-text color="subdued">The copies cover only brands this store has, leave anything already set here alone, and do not stay linked afterwards. Permissions are matched by staff name: each person must have opened the app on this store once.</s-text>}
            </>
          )}
        </s-stack>
      </s-section>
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
      </div>
      <s-section heading="Alert and copy email addresses">
        <s-stack gap="base">
          <s-text>Type one or more addresses separated by commas. With none saved, the daily container alert is not sent and balance reminders are copied to customer service only.</s-text>
          {mailNotice && <s-banner tone={mailNotice.tone}>{mailNotice.text}</s-banner>}
          {mails === null && !mailNotice && <s-text color="subdued">Loading…</s-text>}
          {mails !== null && [['containerAlertTo', 'Container alert (containers due in 2 and 7 days) goes to'], ['balanceCopyTo', 'Balance reminder copy goes to'], ['supplierTestTo', 'Supplier test address: every Process Order and Chase-up email goes here instead of the supplier (leave empty to email the real suppliers)']].map(([key, label]) => (
            <AddressRow key={key} label={label} value={mailDrafts[key] ?? ''} placeholder="name@example.com, other@example.com" onInput={(e) => setMailDrafts((d) => ({ ...d, [key]: e.currentTarget.value }))} onSave={() => saveMail(key)} disabled={!canWrite || (mailDrafts[key] ?? '').trim() === mails[key].join(', ') || undefined} loading={mailBusy === key || undefined} />
          ))}
        </s-stack>
      </s-section>
      <s-section heading="Shop payments (store orders)">
        <s-stack gap="base">
          <s-text>An order is a store order when it was rung up on Shopify's till (Point of Sale) or paid with one of these payment methods: card or cash taken at the shop counter. Type each payment method name exactly as Shopify shows it on the order, one per line (capitals, spaces and underscores do not matter).</s-text>
          {shopPayNotice && <s-banner tone={shopPayNotice.tone}>{shopPayNotice.text}</s-banner>}
          {shopPay === null && !shopPayNotice && <s-text color="subdued">Loading…</s-text>}
          {shopPay !== null && (
            <div style={{ display: 'grid', gap: 10, maxWidth: 560 }}>
              <s-text-area label="Shop payment method names" rows="6" value={shopPay} onInput={(e) => setShopPay(e.currentTarget.value)} />
              <div><LegacyButton tone="navy" onClick={saveShopPayments} loading={shopPayBusy || undefined} disabled={!canWrite || undefined}>Save shop payments</LegacyButton></div>
            </div>
          )}
        </s-stack>
      </s-section>
      <s-section heading="Company details (invoices, delivery notes, supplier order forms)">
        <s-stack gap="base">
          <s-text>The company's legal details printed on invoices, delivery notes and the supplier order form. They are the same for every site.</s-text>
          {companyNotice && <s-banner tone={companyNotice.tone}>{companyNotice.text}</s-banner>}
          {company === null && !companyNotice && <s-text color="subdued">Loading…</s-text>}
          {company && (
            <div style={{ display: 'grid', gap: 10, maxWidth: 560 }}>
              <s-text-field label="Legal name" value={company.legalName} onInput={(e) => { const v = e.currentTarget.value; setCompany((c) => ({ ...c, legalName: v })); }} />
              <s-text-field label="Registered address" value={company.address} onInput={(e) => { const v = e.currentTarget.value; setCompany((c) => ({ ...c, address: v })); }} />
              <s-text-field label="Company registration number" value={company.companyNo} onInput={(e) => { const v = e.currentTarget.value; setCompany((c) => ({ ...c, companyNo: v })); }} />
              <s-text-field label="VAT number" value={company.vatNo} onInput={(e) => { const v = e.currentTarget.value; setCompany((c) => ({ ...c, vatNo: v })); }} />
              <div><LegacyButton tone="navy" onClick={saveCompanyDetails} loading={companyBusy || undefined} disabled={!canWrite || undefined}>Save company details</LegacyButton></div>
            </div>
          )}
        </s-stack>
      </s-section>
      <s-section heading="Site details (emails, invoices, delivery page)">
        <s-stack gap="base">
          <s-text>Each site is a shop front (UD, CFS, TFS…) that sells all the supplier brands. This is what its customers see: three email addresses, phone number, the sender names on emails, and the logo. Upload the logo here: it is kept in Shopify Files (Content &gt; Files) and used in emails, invoices and the delivery confirm page. Customer service is where customers' replies go. Set these for each site before its emails are used.</s-text>
          {brandNotice && <s-banner tone={brandNotice.tone}>{brandNotice.text}</s-banner>}
          {brands === null && !brandNotice && <s-text color="subdued">Loading the brands…</s-text>}
          <div style={{ display: 'flex', gap: 10, alignItems: 'end', flexWrap: 'wrap' }}>
            <div style={{ width: 130 }}><s-text-field label="New site code" placeholder="e.g. UD" value={newSite.code} onInput={(e) => setNewSite((n) => ({ ...n, code: e.currentTarget.value }))} /></div>
            <div style={{ width: 280 }}><s-text-field label="New site name" placeholder="e.g. Urbandeco" value={newSite.name} onInput={(e) => setNewSite((n) => ({ ...n, name: e.currentTarget.value }))} /></div>
            <LegacyButton tone="navy" onClick={addSite} loading={brandBusy === 'add' || undefined} disabled={!canWrite || !newSite.code.trim() || !newSite.name.trim() || undefined}>Add site</LegacyButton>
          </div>
          <div style={GRID}>
          {(brands ?? []).map((b) => (
            <details key={b.code} style={{ border: '1px solid #dcdcdc', borderRadius: 8, padding: '10px 14px' }}>
              <summary style={{ cursor: 'pointer', fontWeight: 600 }}>{b.name} ({b.code}){b.isDefault ? ' · default' : ''}</summary>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                <div style={{ width: 180, height: 56, border: '1px dashed #c9c9c9', borderRadius: 6, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#fff' }}>
                  {b.logoUrl ? <img src={b.logoUrl} alt={`${b.name} logo`} style={{ maxWidth: 170, maxHeight: 48, objectFit: 'contain' }} /> : <span style={{ color: '#8a8a8a', fontSize: 12 }}>No logo yet</span>}
                </div>
                <label style={{ display: 'inline-block' }}>
                  <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" disabled={!canWrite || brandBusy === `${b.code}|logo`} onChange={(e) => uploadLogo(b.code, e)} />
                </label>
                {brandBusy === `${b.code}|logo` && <s-text color="subdued">Uploading…</s-text>}
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                {b.isDefault
                  ? <s-text color="subdued">The default site: an order with no site is sent as this one.</s-text>
                  : <LegacyButton tone="grey" onClick={() => siteAction(`${b.code}|default`, () => makeDefaultSite(b.code), `${b.code} is now the default site.`)} loading={brandBusy === `${b.code}|default` || undefined} disabled={!canWrite || undefined}>Make this the default</LegacyButton>}
                {!b.isDefault && removing !== b.code && <LegacyButton tone="red" onClick={() => setRemoving(b.code)} disabled={!canWrite || undefined}>Remove site</LegacyButton>}
              </div>
              {removing === b.code && (
                <s-banner tone="warning" heading={`Remove ${b.name} (${b.code})?`}>
                  Its email details, logo and Trustpilot address are deleted. Orders that carry this site keep it, and are sent as the default site.
                  <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                    <LegacyButton tone="red" onClick={async () => { const ok = await siteAction(`${b.code}|remove`, () => removeBrandSite(b.code), (r) => `${b.code} removed${r.orders ? ` (${r.orders} order${r.orders === 1 ? '' : 's'} still carry it and use the default site)` : ''}.`); if (ok) setRemoving(null); }} loading={brandBusy === `${b.code}|remove` || undefined}>Yes, remove</LegacyButton>
                    <LegacyButton tone="grey" onClick={() => setRemoving(null)}>Cancel</LegacyButton>
                  </div>
                </s-banner>
              )}
              {BRAND_FIELDS.map(([field, label]) => {
                const k = `${b.code}|${field}`;
                return (
                  <AddressRow key={k} label={label} value={brandDrafts[k] ?? ''} onInput={(e) => setBrandDrafts((d) => ({ ...d, [k]: e.currentTarget.value }))} onSave={() => saveBrand(b.code, field)} disabled={!canWrite || (brandDrafts[k] ?? '').trim() === b[field] || undefined} loading={brandBusy === k || undefined} />
                );
              })}
              </div>
            </details>
          ))}
          </div>
        </s-stack>
      </s-section>
      <s-section heading="Trustpilot invitation addresses">
        <s-stack gap="base">
          <s-text>When a customer is marked Review Eligible, the Trustpilot invitation is sent to the address of the order's brand. A brand with no address uses the one address set on the server (TRUSTPILOT_INVITE_EMAIL), if there is one. Leave it empty to use that.</s-text>
          {tpNotice && <s-banner tone={tpNotice.tone}>{tpNotice.text}</s-banner>}
          {sites === null && !tpNotice && <s-text color="subdued">Loading the brands…</s-text>}
          {(sites ?? []).length > 0 && (
            <div style={{ border: '1px solid #dcdcdc', borderRadius: 8, overflowX: 'auto' }}>
              <div style={{ minWidth: 560 }}>
                <div style={{ ...TP_ROW, background: '#f6f6f7', fontWeight: 600, fontSize: 13 }}><span>Brand</span><span>Trustpilot invitation address</span><span /></div>
                {(sites ?? []).map((site) => (
                  <div key={site.code} style={{ ...TP_ROW, borderTop: '1px solid #ececec' }}>
                    <strong style={{ fontSize: 14 }}>{site.name} ({site.code})</strong>
                    <s-text-field label={`Trustpilot invitation address for ${site.name}`} labelAccessibilityVisibility="exclusive" value={drafts[site.code] ?? ''} placeholder="Trustpilot invitation address" onInput={(e) => setDrafts((d) => ({ ...d, [site.code]: e.currentTarget.value }))} />
                    <LegacyButton tone="navy" onClick={() => saveTrustpilot(site.code)} disabled={!canWrite || (drafts[site.code] ?? '').trim() === site.address || undefined} loading={tpBusy === site.code || undefined}>Save</LegacyButton>
                  </div>
                ))}
              </div>
            </div>
          )}
        </s-stack>
      </s-section>
    </s-page>
  );
}
