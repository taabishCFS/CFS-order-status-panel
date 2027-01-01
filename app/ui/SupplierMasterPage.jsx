import { useEffect, useMemo, useRef, useState } from 'react';
import LegacyButton from './LegacyButton.jsx';
import Pager from './Pager.jsx';
import { pageOf } from './brandTermsImport';
import { useStaff } from './useStaff';
import {
  FREQUENCIES, MAX_IMPORT_BYTES, SOURCES, importMasterSheet, importSummary, loadDateLog, loadMaster, parseMasterCsv, reportCsv, reportFields, reportRows,
  saveReminderGap, saveSupplierMaster, stateText,
} from './supplierMaster';

const PAGE_SIZE = 25;
const STATE_COLOUR = { overdue: '#c4123f', soon: '#c25e00', ok: '#27ae60', none: '#8a8f98' };
const input = { font: 'inherit', padding: '4px 6px', border: '1px solid #c9d1d9', borderRadius: 4, maxWidth: '100%' };
const STYLE = `
.sm-chip { display: inline-block; padding: 2px 8px; border-radius: 10px; color: #fff; font-size: 12px; font-weight: 600; white-space: nowrap; }
.sm-tools { display: flex; flex-wrap: wrap; gap: 12px; align-items: flex-end; margin-bottom: 12px; }
.sm-tools label { display: grid; gap: 4px; font-size: 12px; color: #52606d; }
.sm-note { color: #52606d; font-size: 13px; margin: 0 0 10px; }
`;

const VIEWS = [['master', 'Supplier master'], ['price', 'Price last updated report'], ['data', 'Data last updated report']];

const Chip = ({ state }) => <span className="sm-chip" style={{ background: STATE_COLOUR[state] }}>{stateText(state)}</span>;

// Supplier master: how each supplier's stock comes, and when its price and data were last updated. The reports show which are due for a new one.
export default function SupplierMasterPage() {
  const [data, setData] = useState(null); // { rows, months, vendors }
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [problems, setProblems] = useState([]);
  const [busy, setBusy] = useState(null);
  const [view, setView] = useState('master');
  const [search, setSearch] = useState('');
  const [source, setSource] = useState('');
  const [frequency, setFrequency] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [months, setMonths] = useState('4');
  const [log, setLog] = useState(null); // { id, entries }
  const [adding, setAdding] = useState('');
  const staff = useStaff();
  const dropZone = useRef(null);

  const apply = (d) => { setData(d); setMonths(String(d.months)); };
  useEffect(() => { loadMaster().then((r) => { if (r.ok) apply(r.data); else setError(r.message); }); }, []);
  const reload = async () => { const r = await loadMaster(); if (r.ok) apply(r.data); else setError(r.message); };

  const edit = (id, patch) => setData((d) => ({ ...d, rows: d.rows.map((r) => (r.id === id ? { ...r, ...patch, dirty: true } : r)) }));

  async function save(row) {
    setBusy(row.id);
    const res = await saveSupplierMaster({
      id: row.id, name: row.name, vendor: row.vendor, deliveryTime: row.deliveryTime, website: row.website, comments: row.comments,
      stockSource: row.stockSource, stockFrequency: row.stockFrequency, active: row.active,
      priceDate: row.priceDate, priceNote: row.priceNote, dataDate: row.dataDate, dataNote: row.dataNote,
    });
    setBusy(null);
    if (!res.ok) { setNotice({ tone: 'critical', text: `${row.name}: ${res.message}` }); return; }
    setNotice({ tone: 'success', text: `Saved ${row.name}.` });
    setData((d) => ({ ...d, rows: d.rows.map((r) => (r.id === row.id ? res.data.row : r)) }));
  }

  async function addSupplier() {
    const name = adding.trim();
    if (!name) return;
    setBusy('add');
    const res = await saveSupplierMaster({ name });
    setBusy(null);
    if (!res.ok) { setNotice({ tone: 'critical', text: res.message }); return; }
    setAdding('');
    setNotice({ tone: 'success', text: `Added ${name}. Fill in its details in the list.` });
    await reload();
  }

  async function saveGap() {
    setBusy('months');
    const res = await saveReminderGap(Number(months));
    setBusy(null);
    if (!res.ok) { setNotice({ tone: 'critical', text: res.message }); return; }
    setNotice({ tone: 'success', text: `Saved. Suppliers are asked for a new price or data ${res.data.months} months after the last date.` });
    await reload();
  }

  async function showLog(row) {
    if (log?.id === row.id) { setLog(null); return; }
    const res = await loadDateLog(row.id);
    setLog(res.ok ? { id: row.id, entries: res.data } : { id: row.id, entries: [], error: res.message });
  }

  async function importFile(event) {
    const zone = event.currentTarget;
    const file = zone.files?.[0];
    if (!file) return;
    setProblems([]);
    const clear = () => { try { zone.value = ''; } catch { /* the zone may already be gone */ } };
    if (file.size > MAX_IMPORT_BYTES) { setNotice({ tone: 'critical', text: 'That file is too big. Save the master sheet as CSV and try again.' }); clear(); return; }
    setBusy('import');
    try {
      const parsed = parseMasterCsv(await file.text());
      if (!parsed.ok) { setNotice({ tone: 'critical', text: parsed.message }); return; }
      const res = await importMasterSheet(parsed.rows);
      if (!res.ok) { setNotice({ tone: 'critical', text: res.message }); return; }
      setNotice({ tone: res.data.rejectedCount ? 'warning' : 'success', text: importSummary(res.data) });
      setProblems(res.data.rejected);
      await reload();
    } catch {
      setNotice({ tone: 'critical', text: 'That file could not be read. Save it as CSV (comma separated) and try again.' });
    } finally {
      setBusy(null);
      clear();
    }
  }

  function download() {
    const kind = view === 'data' ? 'data' : 'price';
    const url = URL.createObjectURL(new Blob([reportCsv(shown, kind)], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `supplier-${kind}-report.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  const kind = view === 'data' ? 'data' : 'price';
  const shown = useMemo(() => {
    const needle = search.trim().toLowerCase();
    let rows = (data?.rows ?? []).filter((r) => r.active
      && (!needle || r.name.toLowerCase().includes(needle) || r.vendor.toLowerCase().includes(needle))
      && (!source || r.stockSource === source) && (!frequency || r.stockFrequency === frequency));
    if (status) rows = rows.filter((r) => (view === 'master' ? [r.price.state, r.data.state].includes(status) : reportFields(r, kind).due.state === status));
    return view === 'master' ? rows : reportRows(rows, kind);
  }, [data, search, source, frequency, status, view, kind]);
  const vw = pageOf(shown, page, PAGE_SIZE);
  const counts = useMemo(() => {
    const c = { overdue: 0, soon: 0, none: 0 };
    for (const r of data?.rows ?? []) if (r.active) { const s = reportFields(r, kind).due.state; if (s in c) c[s] += 1; }
    return c;
  }, [data, kind]);

  const can = staff !== null;
  return (
    <s-page inlineSize="large" heading="Supplier master">
      <style>{STYLE}</style>
      {error && <s-banner tone="critical" heading="Could not load the supplier master">{error}</s-banner>}
      {staff === null && <s-banner tone="warning">Changing suppliers needs a verified Shopify staff sign-in.</s-banner>}
      {notice && <s-banner tone={notice.tone} dismissible onDismiss={() => setNotice(null)}>{notice.text}</s-banner>}
      {problems.length > 0 && (
        <s-banner tone="warning" heading="These rows were skipped. Fix them and import again.">
          <s-stack gap="small-200">{problems.slice(0, 10).map((p, i) => <s-text key={i}>{p.line ? `Row ${p.line}: ` : ''}{p.reason}</s-text>)}</s-stack>
        </s-banner>
      )}
      <s-section heading="Set up">
        <s-stack gap="base">
          <p className="sm-note">Each supplier is asked for a new price list or new data {data?.months ?? 4} months after the date you set here, so three times a year. Changing a date moves the next request. The Price and Data reports below show who is due.</p>
          <div className="sm-tools">
            <label>Ask the supplier again after (months)
              <input style={{ ...input, width: 80 }} type="number" min="1" max="24" value={months} onChange={(e) => setMonths(e.target.value)} />
            </label>
            <LegacyButton tone="navy" disabled={!can || busy !== null || undefined} loading={busy === 'months' || undefined} onClick={saveGap}>Save</LegacyButton>
            <label>Add a supplier
              <input style={{ ...input, width: 220 }} value={adding} placeholder="Brand name" onChange={(e) => setAdding(e.target.value)} />
            </label>
            <LegacyButton tone="navy" disabled={!can || !adding.trim() || busy !== null || undefined} loading={busy === 'add' || undefined} onClick={addSupplier}>Add</LegacyButton>
          </div>
          <p className="sm-note">Fill in many suppliers from the master sheet: save the "CFS Online" tab as CSV and choose it here. Brand ID, Brand Name, Delivery Time, the two last-update dates, Stock Frequency, Stock Sources, Stock Format, Brand Website and Comments are read; the login and password columns are never read. A supplier already in the list (same Brand ID or name) is updated; empty cells change nothing.</p>
          <s-drop-zone label="Master sheet (CSV)" accept=".csv,text/csv" ref={dropZone} onChange={importFile} disabled={!can || busy !== null || undefined} />
          {busy === 'import' && <s-text color="subdued">Importing…</s-text>}
        </s-stack>
      </s-section>

      <s-section heading={VIEWS.find((v) => v[0] === view)[1]}>
        <s-stack gap="base">
          <div className="sm-tools">
            {VIEWS.map(([key, label]) => (
              <LegacyButton key={key} tone={view === key ? 'navy' : 'grey'} onClick={() => { setView(key); setPage(1); }}>{label}</LegacyButton>
            ))}
          </div>
          <div className="sm-tools">
            <label>Search<input style={{ ...input, width: 200 }} value={search} placeholder="Brand" onChange={(e) => { setSearch(e.target.value); setPage(1); }} /></label>
            <label>Stock source
              <select style={input} value={source} onChange={(e) => { setSource(e.target.value); setPage(1); }}><option value="">All</option>{Object.entries(SOURCES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            </label>
            <label>How often
              <select style={input} value={frequency} onChange={(e) => { setFrequency(e.target.value); setPage(1); }}><option value="">All</option>{Object.entries(FREQUENCIES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            </label>
            <label>Status
              <select style={input} value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="">All</option><option value="overdue">Overdue</option><option value="soon">Due soon</option><option value="ok">OK</option><option value="none">No date</option></select>
            </label>
            {view !== 'master' && <LegacyButton tone="navy" disabled={shown.length === 0 || undefined} onClick={download}>Download report (CSV)</LegacyButton>}
          </div>
          {data && <s-text>{view === 'data' ? 'Data' : 'Price'}: <b style={{ color: STATE_COLOUR.overdue }}>{counts.overdue} overdue</b>, <b style={{ color: STATE_COLOUR.soon }}>{counts.soon} due within 30 days</b>, {counts.none} with no date. Showing {shown.length} suppliers.</s-text>}
          {data === null && !error && <s-text color="subdued">Loading…</s-text>}
          {data && view === 'master' && (
            <div className="cfs-tblwrap">
              <table className="cfs-tbl">
                <thead><tr><th>Brand</th><th>Shopify brand</th><th>Stock source</th><th>How often</th><th>Delivery time</th><th>Price last updated</th><th>Data last updated</th><th>Next price request</th><th>Next data request</th><th /></tr></thead>
                <tbody>
                  {vw.items.map((r) => (
                    <tr key={r.id}>
                      <td><b>{r.name}</b>{r.brandId != null && <div style={{ color: '#8a8f98', fontSize: 12 }}>ID {r.brandId}</div>}</td>
                      <td>
                        <input style={{ ...input, width: 170 }} list="sm-vendors" value={r.vendor} placeholder="Not linked" onChange={(e) => edit(r.id, { vendor: e.target.value })} />
                      </td>
                      <td><select style={input} value={r.stockSource} onChange={(e) => edit(r.id, { stockSource: e.target.value })}>{Object.entries(SOURCES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></td>
                      <td><select style={input} value={r.stockFrequency} onChange={(e) => edit(r.id, { stockFrequency: e.target.value })}>{Object.entries(FREQUENCIES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></td>
                      <td><input style={{ ...input, width: 100 }} value={r.deliveryTime} onChange={(e) => edit(r.id, { deliveryTime: e.target.value })} /></td>
                      <td>
                        <input style={input} type="date" value={r.priceDate} onChange={(e) => edit(r.id, { priceDate: e.target.value, priceNote: e.target.value ? '' : r.priceNote })} />
                        <input style={{ ...input, width: 90, marginLeft: 4 }} value={r.priceNote} placeholder="Note" onChange={(e) => edit(r.id, { priceNote: e.target.value })} />
                      </td>
                      <td>
                        <input style={input} type="date" value={r.dataDate} onChange={(e) => edit(r.id, { dataDate: e.target.value, dataNote: e.target.value ? '' : r.dataNote })} />
                        <input style={{ ...input, width: 90, marginLeft: 4 }} value={r.dataNote} placeholder="Note" onChange={(e) => edit(r.id, { dataNote: e.target.value })} />
                      </td>
                      <td><Chip state={r.price.state} /><div style={{ fontSize: 12 }}>{r.price.due ?? ''}</div></td>
                      <td><Chip state={r.data.state} /><div style={{ fontSize: 12 }}>{r.data.due ?? ''}</div></td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <LegacyButton tone="navy" disabled={!r.dirty || !can || busy !== null || undefined} loading={busy === r.id || undefined} onClick={() => save(r)}>Save</LegacyButton>{' '}
                        <LegacyButton tone="grey" onClick={() => showLog(r)}>{log?.id === r.id ? 'Hide history' : 'History'}</LegacyButton>
                        {log?.id === r.id && (
                          <div style={{ marginTop: 6, fontSize: 12, textAlign: 'left' }}>
                            {log.error && <span style={{ color: '#c4123f' }}>{log.error}</span>}
                            {!log.error && log.entries.length === 0 && <span>No changes yet.</span>}
                            {log.entries.map((e, i) => (
                              <div key={i}>{new Date(e.at).toLocaleDateString('en-GB')} {e.by ?? ''}: {e.kind} {e.oldDate ?? e.oldNote ?? 'none'} → {e.newDate ?? e.newNote ?? 'none'}</div>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <datalist id="sm-vendors">{data.vendors.map((v) => <option key={v} value={v} />)}</datalist>
            </div>
          )}
          {data && view !== 'master' && (
            <div className="cfs-tblwrap">
              <table className="cfs-tbl">
                <thead><tr><th>Brand</th><th>Stock source</th><th>How often</th><th>{view === 'data' ? 'Data' : 'Price'} last updated</th><th>Note</th><th>Days since</th><th>Next request due</th><th>Status</th></tr></thead>
                <tbody>
                  {vw.items.map((r) => {
                    const f = reportFields(r, kind);
                    return (
                      <tr key={r.id}>
                        <td><b>{r.name}</b></td><td>{SOURCES[r.stockSource]}</td><td>{FREQUENCIES[r.stockFrequency]}</td>
                        <td>{f.date || '—'}</td><td>{f.note}</td><td>{f.due.daysSince ?? '—'}</td><td>{f.due.due ?? '—'}</td><td><Chip state={f.due.state} /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {data && shown.length === 0 && <s-text>No suppliers found.</s-text>}
          {vw.pageCount > 1 && <Pager page={vw.page} pageCount={vw.pageCount} all={false} onPage={setPage} />}
        </s-stack>
      </s-section>
    </s-page>
  );
}
