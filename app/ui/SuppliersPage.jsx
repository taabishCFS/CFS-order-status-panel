import LegacyButton from './LegacyButton.jsx';
import { useEffect, useRef, useState } from 'react';
import { useStaff } from './useStaff';
import { loadSuppliers, saveSupplier } from './supplierChase';
import Pager from './Pager.jsx';
import { rangeText } from './orderList';
import { filterBrands, pageOf } from './brandTermsImport';
import { MAX_IMPORT_BYTES, importSummary, importSuppliers, parseSupplierCsv, suppliersCsv } from './supplierImport';

const PAGE_SIZE = 20;
const ROW = { display: 'grid', gridTemplateColumns: '170px 1.2fr 1fr 1.4fr 70px 80px', gap: 12, alignItems: 'center', padding: '10px 14px' };

// Suppliers: where each brand's order form goes. Brands ordered by hand (or on the supplier's website) get no email.
export default function SuppliersPage() {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(null);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [problems, setProblems] = useState([]);
  const dropZone = useRef(null);
  const staff = useStaff();

  useEffect(() => {
    loadSuppliers().then((r) => { if (r.ok) setRows(r.data); else setError(r.message); });
  }, []);

  async function reload() {
    const r = await loadSuppliers();
    if (r.ok) setRows(r.data); else setError(r.message);
  }

  function download() {
    const url = URL.createObjectURL(new Blob([suppliersCsv(rows ?? [])], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'suppliers.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  async function importFile(event) {
    const zone = event.currentTarget;
    const file = zone.files?.[0];
    if (!file) return;
    setProblems([]);
    const clear = () => { try { zone.value = ''; } catch { /* the zone may already be gone */ } };
    if (file.size > MAX_IMPORT_BYTES) { setNotice({ tone: 'critical', text: 'That file is too big. Save the supplier list as CSV and try again.' }); clear(); return; }
    setBusy('import');
    try {
      const parsed = parseSupplierCsv(await file.text());
      if (!parsed.ok) { setNotice({ tone: 'critical', text: parsed.message }); return; }
      const res = await importSuppliers(parsed.rows);
      if (!res.ok) { setNotice({ tone: 'critical', text: res.message }); return; }
      setNotice({ tone: res.result.rejectedCount ? 'warning' : 'success', text: importSummary(res.result) });
      setProblems(res.result.rejected);
      await reload();
    } catch {
      setNotice({ tone: 'critical', text: 'That file could not be read. Save it as CSV (comma separated) and try again.' });
    } finally {
      setBusy(null);
      clear();
    }
  }

  const edit = (brand, patch) => setRows((list) => list.map((s) => (s.brand === brand ? { ...s, ...patch, dirty: true } : s)));

  async function save(s) {
    setBusy(s.brand);
    const res = await saveSupplier({ brand: s.brand, email: s.email, cc: s.cc, handOrdered: s.handOrdered, address: s.address ?? '' });
    setBusy(null);
    if (!res.ok) { setNotice({ tone: 'critical', text: `${s.brand}: ${res.message}` }); return; }
    setNotice({ tone: 'success', text: `Saved ${s.brand}.` });
    setRows((list) => list.map((x) => (x.brand === s.brand ? { ...x, dirty: false } : x)));
  }

  const shown = filterBrands(rows ?? [], search);
  const view = pageOf(shown, page, PAGE_SIZE);
  return (
    <s-page inlineSize="large" heading="Suppliers">
      <s-button slot="secondary-actions" href="/dashboard">Dashboard</s-button>
      <s-button slot="secondary-actions" href="/supplier-chaseup">Supplier Chaseup</s-button>
      {error && <s-banner tone="critical" heading="Could not load suppliers">{error}</s-banner>}
      {staff === null && <s-banner tone="warning">Changing suppliers needs a verified Shopify staff sign-in.</s-banner>}
      {notice && <s-banner tone={notice.tone} dismissible onDismiss={() => setNotice(null)}>{notice.text}</s-banner>}
      {problems.length > 0 && (
        <s-banner tone="warning" heading="These rows were skipped. Fix them and import again.">
          <s-stack gap="small-200">
            {problems.slice(0, 10).map((p, i) => <s-text key={i}>{p.line ? `Row ${p.line}: ` : ''}{p.reason}</s-text>)}
            {problems.length > 10 && <s-text color="subdued">...and more.</s-text>}
          </s-stack>
        </s-banner>
      )}
      <s-section heading="Fill in many suppliers from a spreadsheet">
        <s-stack gap="base">
          <s-text>1. Download the supplier list. 2. In Excel fill in the columns Brand Name, Email, Copy to (optional), Order process (WEBSITE for brands ordered by hand, ORDER FORM for brands that are emailed) and Collection address (optional). A name like "Actona Group (Moda)" is saved as "Actona Group". 3. Save it as CSV and drop it below. A box left empty keeps what the brand has now.</s-text>
          <s-stack direction="inline" gap="base" alignItems="center">
            <LegacyButton tone="navy" disabled={rows === null || undefined} onClick={download}>Download supplier list (CSV)</LegacyButton>
          </s-stack>
          <s-drop-zone ref={dropZone} label="Import suppliers (CSV)" accept=".csv" disabled={staff === null || busy === 'import' || undefined} onChange={importFile} />
          {busy === 'import' && <s-text color="subdued">Importing...</s-text>}
        </s-stack>
      </s-section>
      <s-section heading="Supplier order emails">
        <s-stack gap="base">
          <s-text>Process Order and Chaseup email the order form to the address saved for the brand. Tick "Ordered by hand" for brands you order from on the phone or the supplier's website: they get no email, but their lines still move to Order in Progress. Separate several email addresses with commas.</s-text>
          <s-search-field label="Find a brand" value={search} onInput={(e) => { setSearch(e.currentTarget.value); setPage(1); }} />
          {rows === null && !error && <s-text>Loading...</s-text>}
          {rows !== null && (
            <s-stack direction="inline" gap="base" alignItems="center">
              <s-text>{rangeText(view.page, PAGE_SIZE, shown.length, false)}{search.trim() ? ' found' : ''}.</s-text>
              {view.pageCount > 1 && <Pager page={view.page} pageCount={view.pageCount} all={false} onPage={setPage} />}
            </s-stack>
          )}
          {view.items.length > 0 && (
            <div style={{ border: '1px solid #dcdcdc', borderRadius: 8, overflowX: 'auto' }}>
              <div style={{ minWidth: 900 }}>
                <div style={{ ...ROW, background: '#f6f6f7', fontWeight: 600, fontSize: 13 }}>
                  <span>Brand</span><span>Supplier email</span><span>Copy to (optional)</span><span>Collection address</span><span>By hand</span><span />
                </div>
                {view.items.map((s) => (
                  <div key={s.brand} style={{ ...ROW, borderTop: '1px solid #ececec' }}>
                    <span style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <strong style={{ fontSize: 14 }}>{s.brand}</strong>
                      {s.handOrdered ? <s-badge tone="info">By hand</s-badge> : s.email ? <s-badge tone="success">Email set</s-badge> : <s-badge tone="warning">No email yet</s-badge>}
                    </span>
                    <s-text-field label="Supplier email" labelAccessibilityVisibility="exclusive" value={s.email} onInput={(e) => edit(s.brand, { email: e.currentTarget.value })} />
                    <s-text-field label="Copy to" labelAccessibilityVisibility="exclusive" value={s.cc} onInput={(e) => edit(s.brand, { cc: e.currentTarget.value })} />
                    <s-text-field label="Collection address" labelAccessibilityVisibility="exclusive" value={s.address ?? ''} onInput={(e) => edit(s.brand, { address: e.currentTarget.value })} />
                    <s-checkbox label="Ordered by hand (no email)" labelAccessibilityVisibility="exclusive" checked={s.handOrdered} onChange={() => edit(s.brand, { handOrdered: !s.handOrdered })} />
                    <LegacyButton tone="navy" disabled={!s.dirty || staff === null || busy !== null || undefined} loading={busy === s.brand || undefined} onClick={() => save(s)}>Save</LegacyButton>
                  </div>
                ))}
              </div>
            </div>
          )}
          {view.pageCount > 1 && <Pager page={view.page} pageCount={view.pageCount} all={false} onPage={setPage} />}
          {rows && shown.length === 0 && <s-text>No brands found.</s-text>}
        </s-stack>
      </s-section>
    </s-page>
  );
}
