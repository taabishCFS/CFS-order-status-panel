import { useEffect, useMemo, useState } from 'react';
import LegacyButton from './LegacyButton.jsx';
import { useStaff } from './useStaff';
import { loadMaster } from './supplierMaster';
import { MAX_IMPORT_BYTES, RUN_TEXT, loadStock, parseStockCsv, previewStockList, runSummary, saveStockSwitch, startStockUpdate } from './stockUpdate';

const input = { font: 'inherit', padding: '4px 6px', border: '1px solid #c9d1d9', borderRadius: 4, maxWidth: '100%' };
const STYLE = `
.su-tools { display: flex; flex-wrap: wrap; gap: 12px; align-items: flex-end; margin-bottom: 12px; }
.su-tools label { display: grid; gap: 4px; font-size: 12px; color: #52606d; }
.su-note { color: #52606d; font-size: 13px; margin: 0 0 10px; }
.su-row { display: flex; gap: 8px; align-items: center; margin: 4px 0; }
.su-chip { display: inline-block; padding: 2px 8px; border-radius: 10px; color: #fff; font-size: 12px; font-weight: 600; }
`;
const RUN_COLOUR = { running: '#c25e00', done: '#27ae60', failed: '#c4123f', interrupted: '#8a8f98' };
const fmt = (iso) => (iso ? new Date(iso).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' }) : '');
const show = (v) => (v === null || v === undefined || v === '' ? '—' : String(v));

function Changes({ store }) {
  const c = store.counts;
  return (
    <s-stack gap="small-200">
      <s-text>
        <b>{c.matched}</b> of {c.variants} Shopify variants are in the list. <b>{c.changed}</b> will change, {c.unchanged} already match
        {c.orderAheadKept ? `, ${c.orderAheadKept} kept as order-ahead (quantity 5)` : ''}{c.orderAheadEnded ? `, ${c.orderAheadEnded} order-ahead switched off` : ''}. The list has {c.listRows} rows; matched on {store.matchKey === 'variantCode' ? 'the variant code' : store.matchKey === 'productCode' ? 'the product code' : 'the SKU'}.
      </s-text>
      {store.changes.length > 0 && (
        <div className="cfs-tblwrap">
          <table className="cfs-tbl">
            <thead><tr><th>SKU</th><th>Product</th><th>Code</th><th>Quantity</th><th>Status</th><th>Due date</th><th>Delivery time</th></tr></thead>
            <tbody>
              {store.changes.map((r) => (
                <tr key={r.variantId}>
                  <td>{r.sku}</td><td>{r.title}</td><td>{r.code}</td>
                  <td>{r.before.qty} → {show(r.qty)}</td>
                  <td>{show(r.before.status)} → {r.status}</td>
                  <td>{show(r.before.dueDate)} → {r.dueDate}</td>
                  <td>{show(r.before.delivery)} → {show(r.delivery ?? r.before.delivery)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {c.changed > store.changes.length && <s-text color="subdued">Showing the first {store.changes.length} of {c.changed} changes.</s-text>}
      {c.notInList > 0 && (
        <details>
          <summary><b>{c.notInList}</b> Shopify variants are not in the supplier's list (missing)</summary>
          <div className="cfs-tblwrap"><table className="cfs-tbl"><thead><tr><th>SKU</th><th>Product</th><th>Code</th><th>Note</th></tr></thead>
            <tbody>{store.notInList.map((r, i) => <tr key={i}><td>{r.sku}</td><td>{r.title}</td><td>{show(r.code)}</td><td>{r.reason}</td></tr>)}</tbody></table></div>
        </details>
      )}
      {c.notInShopify > 0 && (
        <details>
          <summary><b>{c.notInShopify}</b> rows of the list have no product in this store (extra)</summary>
          <div className="cfs-tblwrap"><table className="cfs-tbl"><thead><tr><th>Code</th><th>On hand</th><th>Status</th></tr></thead>
            <tbody>{store.notInShopify.map((r, i) => <tr key={i}><td>{r.code}</td><td>{show(r.onHand)}</td><td>{show(r.status)}</td></tr>)}</tbody></table></div>
        </details>
      )}
      {c.skipped > 0 && (
        <details>
          <summary>{c.skipped} variants skipped</summary>
          {store.skipped.map((r, i) => <div key={i}>{r.sku} {r.title}: {r.reason}</div>)}
        </details>
      )}
    </s-stack>
  );
}

// Stock update: put a supplier's stock list into Shopify (quantity, in/out of stock, restock date, delivery time). Look first, then apply.
export default function StockUpdatePage() {
  const [state, setState] = useState(null); // { on, targets, stores, runs }
  const [suppliers, setSuppliers] = useState([]);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(null);
  const [on, setOn] = useState(false);
  const [targets, setTargets] = useState([]);
  const [supplierId, setSupplierId] = useState('');
  const [file, setFile] = useState(null); // { name, records }
  const [preview, setPreview] = useState(null);
  const staff = useStaff();

  const apply = (s) => { setState(s); setOn(s.on); setTargets(s.targets); };
  const reload = async () => { const r = await loadStock(); if (r.ok) apply(r.data); else setError(r.message); return r; };
  useEffect(() => {
    reload();
    loadMaster().then((r) => { if (r.ok) setSuppliers(r.data.rows.filter((x) => x.active)); });
  }, []);
  // while a run is going, look again every few seconds
  const running = state?.runs.some((r) => r.status === 'running');
  useEffect(() => {
    if (!running) return undefined;
    const t = setInterval(() => { loadStock().then((r) => { if (r.ok) setState((s) => ({ ...s, runs: r.data.runs })); }); }, 4000);
    return () => clearInterval(t);
  }, [running]);

  const can = staff !== null;
  const chosen = useMemo(() => suppliers.find((s) => s.id === supplierId), [suppliers, supplierId]);
  const dirty = state && (on !== state.on || [...targets].sort().join() !== [...state.targets].sort().join());

  async function saveSwitch() {
    setBusy('switch');
    const res = await saveStockSwitch(on, targets);
    setBusy(null);
    if (!res.ok) { setNotice({ tone: 'critical', text: res.message }); return; }
    setNotice({ tone: 'success', text: on ? 'Saved. Stock updates are on.' : 'Saved. Stock updates are off.' });
    await reload();
  }

  async function pickFile(event) {
    const zone = event.currentTarget;
    const f = zone.files?.[0];
    if (!f) return;
    setPreview(null);
    const clear = () => { try { zone.value = ''; } catch { /* the zone may already be gone */ } };
    if (f.size > MAX_IMPORT_BYTES * 20) { setNotice({ tone: 'critical', text: 'That file is too big. Save the stock list as CSV and try again.' }); clear(); return; }
    try {
      const parsed = parseStockCsv(await f.text());
      if (!parsed.ok) { setNotice({ tone: 'critical', text: parsed.message }); setFile(null); return; }
      setFile({ name: f.name, records: parsed.records });
      setNotice(null);
    } catch {
      setNotice({ tone: 'critical', text: 'That file could not be read. Save it as CSV (comma separated) and try again.' });
    } finally { clear(); }
  }

  async function runPreview() {
    setBusy('preview');
    setPreview(null);
    const res = await previewStockList(supplierId, file.records);
    setBusy(null);
    if (!res.ok) { setNotice({ tone: 'critical', text: res.message }); return; }
    setNotice(null);
    setPreview(res.data);
  }

  async function start() {
    setBusy('start');
    const res = await startStockUpdate(supplierId, file.records);
    setBusy(null);
    if (!res.ok) { setNotice({ tone: 'critical', text: res.message }); return; }
    setNotice({ tone: 'success', text: 'The update has started. Progress shows under Recent updates.' });
    setPreview(null);
    await reload();
  }

  const nothingToDo = preview && preview.stores.every((s) => s.error || s.readOnly || !s.counts || s.counts.changed + (s.counts.productsChanged ?? 0) === 0);
  return (
    <s-page inlineSize="large" heading="Stock update">
      <style>{STYLE}</style>
      {error && <s-banner tone="critical" heading="Could not load the stock update settings">{error}</s-banner>}
      {staff === null && <s-banner tone="warning">Updating stock needs a verified Shopify staff sign-in.</s-banner>}
      {notice && <s-banner tone={notice.tone} dismissible onDismiss={() => setNotice(null)}>{notice.text}</s-banner>}

      <s-section heading="Switch and stores">
        <s-stack gap="base">
          <p className="su-note">Put a supplier's stock list into Shopify: the quantity, in or out of stock, the restock date and the delivery time of each variant. While the switch is off you can look at what a list would do, but nothing is written.</p>
          {state && (
            <>
              <label className="su-row"><input type="checkbox" checked={on} disabled={!can} onChange={(e) => setOn(e.target.checked)} /> <b>Stock updates are on</b></label>
              <div>Stores that are updated:</div>
              {state.stores.map((s) => (
                <label className="su-row" key={s.shop}>
                  <input type="checkbox" checked={targets.includes(s.shop)} disabled={!can} onChange={(e) => setTargets((t) => (e.target.checked ? [...t, s.shop] : t.filter((x) => x !== s.shop)))} />
                  {s.name} <span style={{ color: '#8a8f98' }}>({s.shop}{s.isHub ? ', hub' : ''})</span>
                  {s.readOnly && <span className="su-chip" style={{ background: '#8a8f98' }}>Read-only: nothing will be written</span>}
                </label>
              ))}
              <div><LegacyButton tone="navy" disabled={!can || !dirty || busy !== null || undefined} loading={busy === 'switch' || undefined} onClick={saveSwitch}>Save</LegacyButton></div>
            </>
          )}
        </s-stack>
      </s-section>

      <s-section heading="Update from a stock list">
        <s-stack gap="base">
          <p className="su-note">Choose the supplier and the stock list saved as CSV, with the headings Product code, on hand, Next Available Date and inOutStock (the file the old stock tool makes). Press Preview to see every change before anything is written.</p>
          <div className="su-tools">
            <label>Supplier
              <select style={{ ...input, minWidth: 260 }} value={supplierId} onChange={(e) => { setSupplierId(e.target.value); setPreview(null); }}>
                <option value="">Choose…</option>
                {suppliers.map((s) => <option key={s.id} value={s.id} disabled={!s.vendor}>{s.name}{s.vendor ? '' : ' (not linked to a Shopify brand)'}</option>)}
              </select>
            </label>
            {chosen && <s-text color="subdued">Brand: {chosen.vendor || '—'}. Delivery time written: {chosen.deliveryTime || 'none'}.</s-text>}
          </div>
          <s-drop-zone label="Stock list (CSV)" accept=".csv,text/csv" onChange={pickFile} disabled={!can || busy !== null || undefined} />
          {file && <s-text>{file.name}: {file.records.length} rows.</s-text>}
          <div className="su-tools">
            <LegacyButton tone="navy" disabled={!can || !supplierId || !file || busy !== null || undefined} loading={busy === 'preview' || undefined} onClick={runPreview}>Preview</LegacyButton>
            {preview && (
              <LegacyButton tone="navy" disabled={!can || !preview.on || nothingToDo || busy !== null || undefined} loading={busy === 'start' || undefined} onClick={start}>Apply to Shopify</LegacyButton>
            )}
          </div>
          {preview && !preview.on && <s-banner tone="warning">Stock updates are switched off above, so Apply is not available.</s-banner>}
          {preview && preview.stores.map((s) => (
            <s-section key={s.shop} heading={`${preview.supplier.name} in ${state?.stores.find((x) => x.shop === s.shop)?.name ?? s.shop}`}>
              {s.readOnly && <s-banner tone="warning">This store is read-only. The list can be previewed, but nothing will be written to it.</s-banner>}
              {s.error ? <s-banner tone="critical">{s.error}</s-banner> : <Changes store={s} />}
            </s-section>
          ))}
        </s-stack>
      </s-section>

      <s-section heading="Recent updates">
        {state && state.runs.length === 0 && <s-text>No updates yet.</s-text>}
        {state && state.runs.length > 0 && (
          <div className="cfs-tblwrap">
            <table className="cfs-tbl">
              <thead><tr><th>Started</th><th>Supplier</th><th>Store</th><th>By</th><th>Status</th><th>Result</th></tr></thead>
              <tbody>
                {state.runs.map((r) => (
                  <tr key={r.id}>
                    <td>{fmt(r.startedAt)}</td><td>{r.brand}</td><td>{state.stores.find((s) => s.shop === r.targetShop)?.name ?? r.targetShop}</td><td>{r.by ?? ''}</td>
                    <td><span className="su-chip" style={{ background: RUN_COLOUR[r.status] }}>{RUN_TEXT[r.status]}</span></td>
                    <td>{runSummary(r)}{r.result?.failed?.length ? <details><summary>What Shopify refused</summary>{r.result.failed.map((f, i) => <div key={i}>{f.what}: {f.message}</div>)}</details> : null}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </s-section>
    </s-page>
  );
}
