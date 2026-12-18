import LegacyButton from './LegacyButton.jsx';
import { useCallback, useEffect, useRef, useState } from 'react';
import EmptyState from './EmptyState.jsx';
import { useStaff } from './useStaff';
import Pager from './Pager.jsx';
import { rangeText } from './orderList';
import { LegacyBarCss } from './LegacyBar.jsx';
import { CREDIT_FOC, SBTS_STATUSES, SBTS_TYPES, VIEW_OPTIONS, addFreeStock, addedOn, editFrom, emptyInput, updateFreeStock, inputProblem, loadFreeStock, markCollected, removeMany, removedText, typeLabel } from './freeStock';
import { loadReportLink } from './reports';

const PAGE_SIZE = 50;

// SBTS / Display: goods that are not free stock. "Send Back To Supplier" items are cancelled or returned goods we can send back to the supplier;
// "Display" items are showroom pieces. Staff tick items to mark them collected by the supplier, or to remove them.
export default function SbtsPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(null);
  const [search, setSearch] = useState('');
  const [view, setView] = useState('all'); // the old list shows used-up rows too
  const [status, setStatus] = useState('');
  const [creditFoc, setCreditFoc] = useState('');
  const [type, setType] = useState('');
  const [brand, setBrand] = useState('');
  const [page, setPage] = useState(1);
  const [form, setForm] = useState({ ...emptyInput(), itemType: 'SBTS' });
  const [picked, setPicked] = useState([]); // ids of the ticked items
  const [confirmRemove, setConfirmRemove] = useState(false);
  const staff = useStaff();
  const timer = useRef(null);

  const load = useCallback(async (next = {}) => {
    const res = await loadFreeStock({ search, view, type, brand, status, creditFoc, group: 'other', page, ...next });
    if (res.ok) { setData(res.data); setError(null); setPicked([]); setConfirmRemove(false); } else setError(res.message);
  }, [search, view, type, brand, status, creditFoc, page]);

  useEffect(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(load, search ? 300 : 0);
    return () => clearTimeout(timer.current);
  }, [load, search]);

  const set = (name) => (e) => setForm((f) => ({ ...f, [name]: e.currentTarget.value }));
  const items = data?.items ?? [];
  const canWrite = Boolean(staff);
  const allPicked = items.length > 0 && picked.length === items.length;
  const toggle = (id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  async function add() {
    const problem = inputProblem(form);
    if (problem) { setNotice({ tone: 'critical', text: problem }); return; }
    setBusy('add');
    const res = await addFreeStock(form);
    setBusy(null);
    if (!res.ok) { setNotice({ tone: 'critical', text: res.message }); return; }
    setNotice({ tone: 'success', text: `Added ${form.qty} x ${form.productCode} (${typeLabel(form.itemType)}).` });
    setForm({ ...emptyInput(), itemType: form.itemType });
    setView('available');
    setPage(1);
    load({ view: 'available', page: 1 });
  }

  // The old "-- Update Status --" list on each row.
  async function setStatusOf(it, value) {
    const res = await updateFreeStock(it.id, { ...editFrom(it), status: value });
    if (!res.ok) { setNotice({ tone: 'critical', text: res.message }); return; }
    load();
  }

  async function collect(flag) {
    setBusy(flag ? 'collect' : 'uncollect');
    const res = await markCollected(picked, flag);
    setBusy(null);
    if (!res.ok) { setNotice({ tone: 'critical', text: res.message }); return; }
    setNotice({ tone: 'success', text: flag ? `Marked ${res.changed} item${res.changed === 1 ? '' : 's'} collected.` : `Removed ${res.changed} item${res.changed === 1 ? '' : 's'} from collected.` });
    load();
  }

  async function remove() {
    setBusy('remove');
    const res = await removeMany(picked);
    setBusy(null);
    setConfirmRemove(false);
    if (!res.ok) { setNotice({ tone: 'critical', text: res.message }); return; }
    setNotice({ tone: res.kept ? 'warning' : 'success', text: removedText(res.removed, res.kept) });
    load();
  }

  async function download() {
    if (data && data.total === 0) { setNotice({ tone: 'warning', text: 'Nothing to download: no records match.' }); return; }
    setBusy('download');
    const res = await loadReportLink('sbtsstock', null);
    setBusy(null);
    setNotice(res.ok ? { tone: 'success', text: 'The list is ready (the link works for 5 minutes).', link: res.data } : { tone: 'critical', text: res.message });
  }

  return (
    <s-page inlineSize="large" heading="SBTS/ Display Items">
      <s-button slot="secondary-actions" href="/dashboard">Dashboard</s-button>
      <s-button slot="secondary-actions" href="/stock">Stock</s-button>
      <s-button slot="secondary-actions" href="/">Orders</s-button>

      {error && <s-banner tone="critical" heading="Could not load the list">{error}</s-banner>}
      {staff === null && <s-banner tone="warning">Changing this list needs a verified Shopify staff sign-in.</s-banner>}
      {notice && (
        <s-banner tone={notice.tone} dismissible onDismiss={() => setNotice(null)}>
          {notice.text}
          {notice.link && <s-link href={notice.link.url} target="_blank">Download {notice.link.filename}</s-link>}
        </s-banner>
      )}

      <s-section heading="Add an item" id="add-sbts">
        <s-stack gap="base">
          <s-text>Send Back To Supplier items are cancelled or returned goods we can send back to the supplier. Display items are showroom pieces.</s-text>
          <s-grid gridTemplateColumns="repeat(auto-fit, minmax(min(100%, 200px), 1fr))" gap="base">
            <s-select label="Type" value={form.itemType} onChange={set('itemType')}>
              {SBTS_TYPES.map((t) => <s-option key={t.value} value={t.value}>{t.label}</s-option>)}
            </s-select>
            <s-text-field label="Brand" value={form.brand} onInput={set('brand')} />
            <s-text-field label="Product code" value={form.productCode} onInput={set('productCode')} />
            <s-text-field label="Product name" value={form.productName} onInput={set('productName')} />
            <s-text-field label="Quantity" value={form.qty} onInput={set('qty')} />
            <s-text-field label="Cost each (optional)" value={form.cost} onInput={set('cost')} />
            <s-text-field label="Source order no. (optional)" value={form.sourceOrder} onInput={set('sourceOrder')} />
          </s-grid>
          <s-text-field label="Remarks (optional)" value={form.remarks} onInput={set('remarks')} />
          <s-stack direction="inline" gap="base">
            <LegacyButton tone="navy" onClick={add} disabled={!canWrite || busy === 'add' || undefined} loading={busy === 'add' || undefined}>Add item</LegacyButton>
          </s-stack>
        </s-stack>
      </s-section>

      <LegacyBarCss />
      <div className="cfs-barwrap">
        <div className="cfs-bar cfs-band">
          <span className="cfs-count">{data === null ? 'Loading...' : rangeText(data.page, PAGE_SIZE, data.total, false)}</span>
          {data && data.pageCount > 1 && <Pager page={data.page} pageCount={data.pageCount} all={false} onPage={setPage} />}
          <span className="cfs-grow" />
          <LegacyButton tone="navy" onClick={() => document.getElementById('add-sbts')?.scrollIntoView({ behavior: 'smooth' })}>Add New</LegacyButton>
          <LegacyButton tone="grey" onClick={download} loading={busy === 'download' || undefined}>Export</LegacyButton>
        </div>
        <div className="cfs-bar cfs-band">
          <select aria-label="Brand" value={brand} onChange={(e) => { setBrand(e.target.value); setPage(1); }}>
            <option value="">-- All Brands --</option>
            {(data?.brands ?? []).map((b) => <option key={b} value={b}>{b}</option>)}
          </select>
          <select aria-label="Item type" value={type} onChange={(e) => { setType(e.target.value); setPage(1); }}>
            <option value="">-- Item Type --</option>
            {SBTS_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
          <select aria-label="Status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
            <option value="">-- Status --</option>
            {SBTS_STATUSES.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
          <select aria-label="Credit or FOC" value={creditFoc} onChange={(e) => { setCreditFoc(e.target.value); setPage(1); }}>
            <option value="">-- Credit/FOC --</option>
            {CREDIT_FOC.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
          <span className="cfs-grow" />
          <input type="search" placeholder="Search" aria-label="Search" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        </div>
        {items.length > 0 && (
          <div className="cfs-bar cfs-band">
            <span>{picked.length} ticked</span>
            <LegacyButton tone="navy" disabled={!canWrite || picked.length === 0 || busy !== null || undefined} loading={busy === 'collect' || undefined} onClick={() => collect(true)}>Mark Collected</LegacyButton>
            <LegacyButton tone="navy" disabled={!canWrite || picked.length === 0 || busy !== null || undefined} loading={busy === 'uncollect' || undefined} onClick={() => collect(false)}>Remove From Collected</LegacyButton>
            {confirmRemove ? (
              <>
                <span>Move {picked.length} item{picked.length === 1 ? '' : 's'} to Inactive?</span>
                <LegacyButton tone="red" loading={busy === 'remove' || undefined} onClick={remove}>Yes, remove</LegacyButton>
                <LegacyButton tone="grey" onClick={() => setConfirmRemove(false)}>Cancel</LegacyButton>
              </>
            ) : (
              <LegacyButton tone="red" disabled={!canWrite || picked.length === 0 || busy !== null || undefined} onClick={() => setConfirmRemove(true)}>Remove</LegacyButton>
            )}
          </div>
        )}
      </div>

      {data && items.length === 0 && <EmptyState title="Nothing to show" hint={search.trim() || brand || type ? 'Nothing matches those filters.' : view === 'available' ? 'No SBTS or display items yet. Add some below.' : 'Nothing to show.'} />}
      {items.length > 0 && (
        <div className="cfs-tblwrap">
          <table className="cfs-tbl">
            <thead>
              <tr>
                <th><input type="checkbox" aria-label="Select all on this page" checked={allPicked} onChange={() => setPicked(allPicked ? [] : items.map((i) => i.id))} /></th>
                <th>Items</th><th>Code</th><th>Brand</th><th>Qty</th><th>Cost</th><th>Remarks</th><th>WHS Code</th><th>RMA No</th><th>Allocate</th><th>Credit/FOC</th><th>Type</th><th>Status</th>
              </tr>
            </thead>
            <tbody>
              {items.map((it) => (
                <tr key={it.id}>
                  <td className="ctr"><input type="checkbox" aria-label={`Select ${it.productName}`} checked={picked.includes(it.id)} onChange={() => toggle(it.id)} /></td>
                  <td>{it.productName}<br /><span className="red">{it.warehouseCode}</span>{it.collected && <><br /><span className="green">Collected</span></>}</td>
                  <td>{it.productCode}</td>
                  <td>{it.brand}</td>
                  <td className="num">{it.qty}</td>
                  <td className="num">{it.cost}</td>
                  <td className="small">{it.remarks}</td>
                  <td>{it.warehouseCode}</td>
                  <td>{it.rma}</td>
                  <td className="small">{it.allocatedTo?.join(', ')}</td>
                  <td>{it.creditFoc}</td>
                  <td className="ctr"><span className="green">{String(it.itemType).toUpperCase()}</span>{it.addedByName && <><br />{String(it.addedByName).toUpperCase()}</>}{addedOn(it.createdAt) && <> <span style={{ color: '#e8590c' }}>{addedOn(it.createdAt)}</span></>}</td>
                  <td>
                    <select aria-label="Update status" value={it.status ?? ''} disabled={!canWrite || undefined} onChange={(e) => setStatusOf(it, e.target.value)}>
                      <option value="">-- Update Status --</option>
                      {[...new Set([...SBTS_STATUSES, it.status].filter(Boolean))].map((o) => <option key={o} value={o}>{o}</option>)}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </s-page>
  );
}
