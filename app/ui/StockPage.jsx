import LegacyButton from './LegacyButton.jsx';
import { useCallback, useEffect, useRef, useState } from 'react';
import EmptyState from './EmptyState.jsx';
import { useStaff } from './useStaff';
import Pager from './Pager.jsx';
import { rangeText } from './orderList';
import { addFreeStock, addedOn, allocateToOrder, editFrom, sourceLines, emptyInput, inputProblem, loadFreeStock, makeActive, removeMany, removedText, takeBack, updateFreeStock } from './freeStock';
import { loadPermissions } from './permissions';
import { MAX_IMPORT_BYTES, importFreeStock, importSummary, parseFreeStockCsv } from './freeStockImport';
import { loadReportLink } from './reports';
import { LegacyBarCss } from './LegacyBar.jsx';

const PAGE_SIZE = 50;

// Stock: free stock is what we already own (cancelled or returned goods and the like) and can give to an order instead of buying again.
// This screen keeps the list. Giving stock to an order comes next.
export default function StockPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [problems, setProblems] = useState([]);
  const [busy, setBusy] = useState(null);
  const [search, setSearch] = useState('');
  const [view, setView] = useState('active');
  const [mayStock, setMayStock] = useState(false); // may remove items and take allocations back (the "stock" permission)
  const [picked, setPicked] = useState([]); // ids of the ticked rows
  const [qty, setQty] = useState(''); // '', 'instock' or 'zero': splits the open tab
  const [type, setType] = useState('');
  const [brand, setBrand] = useState('');
  const [collection, setCollection] = useState('');
  const [page, setPage] = useState(1);
  const [form, setForm] = useState(emptyInput());
  const [editing, setEditing] = useState(null); // { id, form } for the card being corrected
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [allocating, setAllocating] = useState(null); // { id, orderNo, qty } for the row whose ALLOCATE is open
  const staff = useStaff(); // undefined while checking, null when nobody can be verified
  const dropZone = useRef(null);
  const timer = useRef(null);

  const load = useCallback(async (next = {}) => {
    const q = { search, view, qty, type, brand, collection, group: 'free', page, ...next };
    const res = await loadFreeStock(q);
    if (res.ok) { setData(res.data); setError(null); setPicked([]); setConfirmRemove(false); } else setError(res.message);
  }, [search, view, qty, type, brand, collection, page]);

  // Reload when the view, type or page changes straight away; typing in the search waits a moment.
  useEffect(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(load, search ? 300 : 0);
    return () => clearTimeout(timer.current);
  }, [load, search]);

  useEffect(() => {
    let live = true;
    loadPermissions().then((r) => { if (live && r.ok) setMayStock(r.data.me.keys.includes('stock') || r.data.me.keys.includes('super_admin')); });
    return () => { live = false; };
  }, []);

  const set = (name) => (e) => setForm((f) => ({ ...f, [name]: e.currentTarget.value }));

  async function add() {
    const problem = inputProblem(form);
    if (problem) { setNotice({ tone: 'critical', text: problem }); return; }
    setBusy('add');
    const res = await addFreeStock(form);
    setBusy(null);
    if (!res.ok) { setNotice({ tone: 'critical', text: res.message }); return; }
    setNotice({ tone: 'success', text: `Added ${form.qty} x ${form.productCode} (${form.brand}).` });
    setForm(emptyInput());
    setView('active');
    setPage(1);
    load({ view: 'active', page: 1 });
  }

  const setEdit = (name) => (e) => setEditing((c) => ({ ...c, form: { ...c.form, [name]: e.currentTarget.value } }));

  async function saveEdit() {
    const problem = inputProblem(editing.form, 0);
    if (problem) { setNotice({ tone: 'critical', text: problem }); return; }
    setBusy(`${editing.id}:save`);
    const res = await updateFreeStock(editing.id, editing.form);
    setBusy(null);
    if (!res.ok) { setNotice({ tone: 'critical', text: res.message }); return; }
    setNotice({ tone: 'success', text: `Saved ${editing.form.productCode} (${editing.form.brand}).` });
    setEditing(null);
    load();
  }

  // The old "Collection ?" list on each row.
  async function setCollectionOf(it, value) {
    const res = await updateFreeStock(it.id, { ...editFrom(it), collection: value });
    if (!res.ok) { setNotice({ tone: 'critical', text: res.message }); return; }
    load();
  }

  // The Remove button: the warehouse says these are not there, so they move to Inactive. Make Active puts them back.
  async function moveTicked(toActive) {
    setBusy(toActive ? 'activate' : 'remove');
    const res = toActive ? await makeActive(picked) : await removeMany(picked);
    setBusy(null);
    setConfirmRemove(false);
    if (!res.ok) { setNotice({ tone: 'critical', text: res.message }); return; }
    setNotice({ tone: 'success', text: toActive ? `Put ${res.changed} item${res.changed === 1 ? '' : 's'} back on the Active list.` : removedText(res.removed, res.kept) });
    load();
  }

  // The old ALLOCATE: pick how many and type the order number; the server finds the order's line with this product code.
  async function allocateNow(it) {
    const a = allocating;
    if (!a?.qty) { setNotice({ tone: 'critical', text: 'Select Qty.' }); return; }
    if (!a.orderNo.trim()) { setNotice({ tone: 'critical', text: 'Enter Valid Order No.' }); return; }
    setBusy(`${it.id}:allocate`);
    const res = await allocateToOrder(it.id, a.orderNo, Number(a.qty));
    setBusy(null);
    if (!res.ok) { setNotice({ tone: 'critical', text: res.message }); return; }
    setNotice({ tone: 'success', text: `Allocated ${a.qty} x ${it.productCode} to ${res.orderName}.` });
    setAllocating(null);
    load();
  }

  // The red cross under Allocate: take that allocation back so the quantity returns to the stock row.
  async function takeBackOne(a) {
    setBusy(`${a.id}:back`);
    const res = await takeBack(a.orderId, a.id);
    setBusy(null);
    if (!res.ok) { setNotice({ tone: 'critical', text: res.message }); return; }
    setNotice({ tone: 'success', text: `Took ${a.orderName} x${a.qty} back.` });
    load();
  }

  async function download(kind, text) {
    if (kind === 'freestock' && data && data.total === 0) { setNotice({ tone: 'warning', text: 'Nothing to download: no records match.' }); return; }
    setBusy(kind);
    const res = await loadReportLink(kind, null);
    setBusy(null);
    setNotice(res.ok ? { tone: 'success', text, link: res.data } : { tone: 'critical', text: res.message });
  }

  async function importFile(event) {
    const zone = event.currentTarget;
    const file = zone.files?.[0];
    if (!file) return;
    setProblems([]);
    const clear = () => { try { zone.value = ''; } catch { /* the zone may already be gone */ } };
    if (file.size > MAX_IMPORT_BYTES) { setNotice({ tone: 'critical', text: 'That file is too big. Save the stock list as CSV and try again.' }); clear(); return; }
    setBusy('import');
    try {
      const parsed = parseFreeStockCsv(await file.text());
      if (!parsed.ok) { setNotice({ tone: 'critical', text: parsed.message }); return; }
      const res = await importFreeStock(parsed.rows);
      if (!res.ok) { setNotice({ tone: 'critical', text: res.message }); return; }
      setNotice({ tone: res.result.rejectedCount ? 'warning' : 'success', text: importSummary(res.result) });
      setProblems(res.result.rejected);
      setView('active');
      setPage(1);
      await load({ view: 'active', page: 1 });
    } catch {
      setNotice({ tone: 'critical', text: 'That file could not be read. Save it as CSV (comma separated) and try again.' });
    } finally {
      setBusy(null);
      clear();
    }
  }

  const items = data?.items ?? [];
  const canWrite = Boolean(staff);

  return (
    <s-page heading="Free Stock" inlineSize="large">
      <s-button slot="secondary-actions" href="/dashboard">Dashboard</s-button>
      <s-button slot="secondary-actions" href="/">Orders</s-button>

      {error && <s-banner tone="critical" heading="Could not load the stock">{error}</s-banner>}
      {staff === null && <s-banner tone="warning">Changing stock needs a verified Shopify staff sign-in.</s-banner>}
      {notice && (
        <s-banner tone={notice.tone} dismissible onDismiss={() => setNotice(null)}>
          {notice.text}
          {notice.link && <s-link href={notice.link.url} target="_blank">Download {notice.link.filename}</s-link>}
        </s-banner>
      )}
      {problems.length > 0 && (
        <s-banner tone="warning" heading="These rows were skipped. Fix them and import again.">
          <s-stack gap="small-200">
            {problems.slice(0, 10).map((p, i) => <s-text key={i}>{p.line ? `Row ${p.line}: ` : ''}{p.reason}</s-text>)}
            {problems.length > 10 && <s-text color="subdued">...and more.</s-text>}
          </s-stack>
        </s-banner>
      )}

      <LegacyBarCss />
      <div className="cfs-barwrap">
        <div className="cfs-bar cfs-band">
          <span className="cfs-count">{data === null ? 'Loading...' : rangeText(data.page, PAGE_SIZE, data.total, false)}</span>
          {data && data.pageCount > 1 && <Pager page={data.page} pageCount={data.pageCount} all={false} onPage={setPage} />}
          <span className="cfs-grow" />
          <LegacyButton tone="navy" onClick={() => document.getElementById('add-free-stock')?.scrollIntoView({ behavior: 'smooth' })}>Add New</LegacyButton>
          {mayStock && (confirmRemove ? (
            <span className="cfs-inline">
              <span>Move {picked.length} item{picked.length === 1 ? '' : 's'} to Inactive?</span>
              <LegacyButton tone="red" onClick={() => moveTicked(false)} loading={busy === 'remove' || undefined}>Yes</LegacyButton>
              <LegacyButton tone="grey" onClick={() => setConfirmRemove(false)}>Cancel</LegacyButton>
            </span>
          ) : view === 'inactive' ? (
            <LegacyButton tone="navy" disabled={picked.length === 0 || busy !== null || undefined} loading={busy === 'activate' || undefined} onClick={() => moveTicked(true)}>Make Active</LegacyButton>
          ) : (
            <LegacyButton tone="red" disabled={picked.length === 0 || busy !== null || undefined} onClick={() => setConfirmRemove(true)}>Remove</LegacyButton>
          ))}
          <LegacyButton tone="grey" onClick={() => download('freestock', 'The stock list is ready (the link works for 5 minutes).')} loading={busy === 'freestock' || undefined}>Export</LegacyButton>
        </div>
        <div className="cfs-bar cfs-band">
          <select aria-label="Brand" value={brand} onChange={(e) => { setBrand(e.target.value); setPage(1); }}>
            <option value="">-- All Brands --</option>
            {(data?.brands ?? []).map((b) => <option key={b} value={b}>{b}</option>)}
          </select>
          {(data?.itemTypes?.length ?? 0) > 1 && (
            <select aria-label="Type" value={type} onChange={(e) => { setType(e.target.value); setPage(1); }}>
              <option value="">-- All Types --</option>
              {data.itemTypes.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          )}
          <select aria-label="Collection status" value={collection} onChange={(e) => { setCollection(e.target.value); setPage(1); }}>
            <option value="">-- Collection Status --</option>
            <option value="collected">Collected</option>
            <option value="not_collected">Not Collected</option>
          </select>
          <span className="cfs-pills">
            {[['view', 'active', 'Active', false], ['view', 'inactive', 'Inactive', false], ['qty', 'instock', 'In stock', true], ['qty', 'zero', 'Zero qty', false]].map(([kind, v, label, warm]) => {
              const on = kind === 'view' ? view === v : qty === v;
              const count = data?.counts ? ` (${data.counts[v]})` : '';
              const press = () => { if (kind === 'view') setView(v); else setQty(qty === v ? '' : v); setPage(1); };
              return <button type="button" key={v} className={`cfs-pill-b${on ? ' on' : ''}${warm ? ' warm' : ''}`} aria-pressed={on} onClick={press}>{label}{count}</button>;
            })}
          </span>
          <span className="cfs-grow" />
          <input type="search" placeholder="Search" aria-label="Search stock" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        </div>
      </div>
      {data && items.length === 0 && <EmptyState title="Nothing to show" hint={search.trim() ? 'Nothing matches that search.' : view === 'active' ? 'No active free stock yet. Add some below.' : 'Nothing here.'} />}
      {items.length > 0 && (
        <div className="cfs-tblwrap">
          <table className="cfs-tbl">
            <thead>
              <tr><th><input type="checkbox" aria-label="Select all on this page" checked={items.length > 0 && picked.length === items.length} onChange={() => setPicked(picked.length === items.length ? [] : items.map((i) => i.id))} />fld</th><th>Order</th><th>Items</th><th>Code</th><th>Brand</th><th>Qty</th><th>Cost</th><th>WHS Code</th><th>Remarks</th><th>Type</th><th>Allocate</th><th>Collection ?</th><th></th></tr>
            </thead>
            <tbody>
              {items.map((it) => {
                const e = editing?.id === it.id ? editing.form : null; // this row is open for editing in place
                const cell = (name, wide) => <input className={`cfs-cell${wide ? ' wide' : ''}`} aria-label={name} value={e[name] ?? ''} onChange={setEdit(name)} />;
                return (
                <tr key={it.id}>
                  <td className="ctr"><input type="checkbox" aria-label={`Select ${it.productName}`} checked={picked.includes(it.id)} onChange={() => setPicked((p) => (p.includes(it.id) ? p.filter((x) => x !== it.id) : [...p, it.id]))} /><br /><span className="red">{it.seq}</span></td>
                  <td>{e ? cell('sourceOrder') : sourceLines(it.sourceOrder).map((l, i) => <div key={i}>{l}</div>)}</td>
                  <td>{e ? cell('productName', true) : it.productName}</td>
                  <td>{e ? cell('productCode') : it.productCode}</td>
                  <td>{e ? cell('brand') : it.brand}</td>
                  <td className="num">{e ? cell('qty') : it.qty}</td>
                  <td className="num">{e ? cell('cost') : it.cost}</td>
                  <td>{e ? cell('warehouseCode') : it.warehouseCode}</td>
                  <td className="small" style={{ whiteSpace: 'pre-line' }}>{e ? cell('remarks', true) : [it.rma && `RMA ${it.rma}`, it.remarks].filter(Boolean).join('\n')}</td>
                  <td className="ctr"><span className="green">{String(it.itemType || 'freeStock').toUpperCase()}</span>{it.addedByName && <><br />{String(it.addedByName).toUpperCase()}</>}{addedOn(it.createdAt) && <><br /><span style={{ color: '#e8590c' }}>{addedOn(it.createdAt)}</span></>}</td>
                  <td className="small">
                    {(it.allocations ?? []).map((a) => (
                      <div key={a.id} className="red">
                        {a.orderName} x{a.qty}
                        {mayStock && <button type="button" className="cfs-x" aria-label={`Take ${a.orderName} back`} title="Take this allocation back" disabled={busy !== null || undefined} onClick={() => takeBackOne(a)}>{busy === `${a.id}:back` ? '...' : '✖'}</button>}
                      </div>
                    ))}
                    {mayStock && it.isActive && Number(it.qty) > 0 && (allocating?.id === it.id ? (
                      <div className="cfs-alloc">
                        <select aria-label="Quantity to allocate" value={allocating.qty} onChange={(ev) => setAllocating((a) => ({ ...a, qty: ev.target.value }))}>
                          <option value="">- Select Qty -</option>
                          {Array.from({ length: Math.min(Number(it.qty), 500) }, (_, n) => <option key={n + 1} value={String(n + 1)}>{n + 1}</option>)}
                        </select>
                        <input className="cfs-cell" placeholder="Order no. e.g. CFS123456" aria-label="Order number" value={allocating.orderNo} onChange={(ev) => setAllocating((a) => ({ ...a, orderNo: ev.target.value }))} />
                        <LegacyButton tone="navy" onClick={() => allocateNow(it)} loading={busy === `${it.id}:allocate` || undefined} disabled={busy !== null || undefined}>Allocate »</LegacyButton>
                        <LegacyButton tone="grey" onClick={() => setAllocating(null)}>Cancel</LegacyButton>
                      </div>
                    ) : (
                      <LegacyButton tone="navy" disabled={busy !== null || undefined} onClick={() => setAllocating({ id: it.id, orderNo: '', qty: '' })}>Allocate</LegacyButton>
                    ))}
                  </td>
                  <td>
                    <select aria-label="Collection" value={it.collection ?? ''} disabled={!canWrite || undefined} onChange={(ev) => setCollectionOf(it, ev.target.value)}>
                      <option value="">--</option>
                      <option value="collected">Collected</option>
                      <option value="not_collected">Not Collected</option>
                    </select>
                  </td>
                  <td>
                    {e ? (
                      <>
                        <LegacyButton tone="navy" onClick={saveEdit} loading={busy === `${it.id}:save` || undefined}>Save</LegacyButton>{' '}
                        <LegacyButton tone="grey" onClick={() => setEditing(null)}>Cancel</LegacyButton>
                      </>
                    ) : (
                      <LegacyButton tone="navy" disabled={!canWrite || undefined} onClick={() => setEditing({ id: it.id, form: editFrom(it) })}>Edit</LegacyButton>
                    )}
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <s-section heading="Add free stock" id="add-free-stock">
        <s-stack gap="base">
          <s-text>Free stock is goods we already own, such as a cancelled or returned order. Add what we hold so it can be given to another order.</s-text>
          <s-grid gridTemplateColumns="repeat(auto-fit, minmax(min(100%, 200px), 1fr))" gap="base">
            <s-text-field label="Brand" value={form.brand} onInput={set('brand')} />
            <s-text-field label="Product code" value={form.productCode} onInput={set('productCode')} />
            <s-text-field label="Product name" value={form.productName} onInput={set('productName')} />
            <s-text-field label="Quantity" value={form.qty} onInput={set('qty')} />
            <s-text-field label="Cost each (optional)" value={form.cost} onInput={set('cost')} />
            <s-text-field label="Source order no. (optional)" value={form.sourceOrder} onInput={set('sourceOrder')} />
          </s-grid>
          <s-text-field label="Remarks (optional)" value={form.remarks} onInput={set('remarks')} />
          <s-stack direction="inline" gap="base">
            <LegacyButton tone="navy" onClick={add} disabled={!canWrite || busy === 'add' || undefined} loading={busy === 'add' || undefined}>Add to stock</LegacyButton>
          </s-stack>
        </s-stack>
      </s-section>

      <s-section heading="Fill in many items from a spreadsheet">
        <s-stack gap="base">
          <s-text>1. Download the sample. 2. Open it in Excel and replace the example row with your stock. 3. Save it as CSV and drop it below.</s-text>
          <s-text color="subdued">Importing adds new rows every time, so do not import a list you downloaded from here. Brand, Qty and Product Code are needed on every row; the other columns can stay blank.</s-text>
          <s-stack direction="inline" gap="base">
            <LegacyButton tone="navy" onClick={() => download('freestocksample', 'The sample is ready (the link works for 5 minutes).')} loading={busy === 'freestocksample' || undefined}>Download sample (CSV)</LegacyButton>
            <LegacyButton tone="navy" onClick={() => download('freestock', 'The stock list is ready (the link works for 5 minutes).')} loading={busy === 'freestock' || undefined}>Download stock list (CSV)</LegacyButton>
          </s-stack>
          <s-drop-zone ref={dropZone} label="Import free stock (CSV)" accept=".csv" disabled={!canWrite || busy === 'import' || undefined} onChange={importFile} />
          {busy === 'import' && <s-text color="subdued">Importing...</s-text>}
        </s-stack>
      </s-section>

    </s-page>
  );
}
