import LegacyButton from './LegacyButton.jsx';
import { useCallback, useEffect, useRef, useState } from 'react';
import OrderTab from './OrderTab.jsx';
import EmptyState from './EmptyState.jsx';
import Pager from './Pager.jsx';
import { DownloadIcon, ReportCss } from './LegacyReport.jsx';
import { addIssue, deletePhoto, issuesLink, loadIssues, saveIssue, uploadPhoto } from './serviceIssues';

const ukToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
const orderUrl = (gid) => `/orders/${gid.split('/').pop()}`;
const CHOICES = { chargeable: ['Chargeable', 'Non Chargeable'], status: ['Open', 'Closed'], mdTd: ['MD', 'TD'] };
const MONEY = new Set(['amount', 'cost', 'price', 'discount', 'finalPrice']);

// The table columns in the old page's order: [field, heading, kind, min width].
const COLUMNS = [
  ['raisedDate', 'Raised Date', 'date', '150px'],
  ['expectedDate', 'Exp. Date', 'date', '150px'],
  ['orderNo', 'Order No.', 'text', '100px'],
  ['brand', 'Brand', 'text', '130px'],
  ['item', 'Item', 'area', '220px'],
  ['code', 'Code', 'text', '120px'],
  ['remark', 'Remark', 'area', '240px'],
  ['qty', 'Qty', 'text', '60px'],
  ['process', 'Process', 'text', '110px'],
  ['chargeable', 'Chargeable?', 'select', '160px'],
  ['amount', 'Amount', 'text', '90px'],
  ['supplierOffered', 'Supplier Offered', 'text', '110px'],
  ['status', 'Status', 'select', '110px'],
  ['rma', 'RMA', 'text', '100px'],
  ['mdTd', 'MD/TD', 'select', '100px'],
  ['cost', 'Cost', 'text', '90px'],
  ['price', 'Price', 'text', '90px'],
  ['discount', 'Discount', 'text', '90px'],
  ['finalPrice', 'Final Price', 'text', '90px'],
  ['van', 'Van', 'text', '90px'],
  ['containerNo', 'Container No.', 'text', '120px'],
  ['takenBy', 'Name', 'text', '120px'],
];

// One editable cell. Dates and lists save when picked, text when the box is left; only this cell shows it is saving.
function Cell({ row, field, heading, kind, width, busy, onSave }) {
  const shown = row[field] === null || row[field] === undefined ? '' : String(row[field]);
  const [value, setValue] = useState(shown);
  useEffect(() => setValue(shown), [shown]);
  const saving = busy === `${row.id}:${field}`;
  const save = (v) => { if (v !== shown) onSave(row, field, v); };
  const common = { className: 'lr-in', 'aria-label': heading, value, disabled: saving || undefined };
  let control;
  if (kind === 'date') control = <input type="date" {...common} onChange={(e) => { const v = e.target.value; setValue(v); save(v); }} />;
  else if (kind === 'select') {
    control = (
      <select {...common} onChange={(e) => { const v = e.target.value; setValue(v); save(v); }}>
        <option value="">--</option>
        {CHOICES[field].map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    );
  } else if (kind === 'area') control = <textarea {...common} onChange={(e) => setValue(e.target.value)} onBlur={(e) => save(e.target.value.trim())} />;
  else control = <input type="text" {...common} onChange={(e) => setValue(e.target.value)} onBlur={(e) => save(e.target.value.trim())} />;
  return <div style={{ minWidth: width }}>{control}</div>;
}

// The same cell for the read-only By Vendor page: plain text, the order number a link, dates as dd/mm/yyyy.
const dmy = (d) => (d ? String(d).split('-').reverse().join('/') : '');
function ReadCell({ row, field, kind }) {
  const v = row[field];
  if (v === null || v === undefined || v === '') return null;
  if (kind === 'date') return dmy(v);
  if (field === 'orderNo' && row.orderId) return <s-link href={orderUrl(row.orderId)}>{String(v)}</s-link>;
  return String(v);
}

function Thumbs({ photos }) {
  if (!photos.length) return <span className="lr-none">No images</span>;
  return (
    <div className="lr-thumbs">
      {photos.map((p, i) => (p.url ? <a key={p.id} href={p.url} target="_blank" rel="noreferrer"><img src={p.url} alt={`Photo ${i + 1}`} loading="lazy" /></a> : <span key={p.id} className="lr-none">Processing…</span>))}
    </div>
  );
}

const BLANK = () => ({ raisedDate: ukToday(), status: 'Open' });

// Service Issue Report (old Order menu; also the old "Images" and "By Vendor" pages): the staff-kept log of service issues.
// `byVendor` is the old Service Issue Report By Vendor page: the same list, read for the vendor view, without Add New.
// `imagesOnly` is the old Service Issue Report Images page: the same list read-only with the pictures, no Vendor list or column.
export default function ServiceIssuesPage({ byVendor, imagesOnly }) {
  const readOnly = Boolean(byVendor || imagesOnly);
  const empty = { from: '', to: '', brand: '', takenBy: '', vendor: '', status: '', q: '', page: 1, all: false };
  const [query, setQuery] = useState(empty);
  const [draft, setDraft] = useState({ from: '', to: '', q: '' });
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [link, setLink] = useState(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(null); // 'refresh' | 'csv' | 'add' | 'upload' | `photo:${fileId}` | `${id}:${field}`
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState(BLANK);
  const [photosFor, setPhotosFor] = useState(null); // issue id whose photos are open
  const [picked, setPicked] = useState([]); // ids of the ticked rows

  const latest = useRef(0);
  const load = useCallback(async () => {
    const mine = ++latest.current;
    setLoading(true);
    const res = await loadIssues(query);
    if (mine !== latest.current) return;
    setLoading(false);
    if (res.ok) { setData(res.data); setError(null); setPicked([]); } else setError(res.message);
  }, [query]);
  useEffect(() => { load(); }, [load]);

  const rows = data?.rows ?? [];
  const photoRow = rows.find((r) => r.id === photosFor) ?? null;
  const change = (next) => { setLink(null); setQuery((q) => ({ ...q, page: 1, all: false, ...next })); };
  const search = () => change({ from: draft.from || draft.to, to: draft.to || draft.from, q: draft.q });
  const reset = () => { setDraft({ from: '', to: '', q: '' }); change(empty); };
  const patch = (id, fields) => setData((d) => (d ? { ...d, rows: d.rows.map((r) => (r.id === id ? { ...r, ...fields } : r)) } : d));

  async function saveField(row, field, value) {
    setBusy(`${row.id}:${field}`);
    const res = await saveIssue(row.id, field, value);
    setBusy(null);
    if (!res.ok) { setNotice({ tone: 'critical', text: `Issue ${row.id}, ${field}: ${res.message}` }); await load(); return; }
    const saved = MONEY.has(field) ? value.replace(/[£,\s]/g, '') : value;
    patch(row.id, { [field]: saved === '' ? null : saved, ...('finalPrice' in res.data ? { finalPrice: res.data.finalPrice } : {}) });
  }
  async function add() {
    setBusy('add');
    const res = await addIssue(form);
    setBusy(null);
    if (!res.ok) { setNotice({ tone: 'critical', text: res.message }); return; }
    setNotice({ tone: 'success', text: `Service issue ${res.data.id} added.` });
    setForm(BLANK());
    setAdding(false);
    await load();
  }
  async function csv() {
    setBusy('csv');
    const res = await issuesLink({ ...query, ids: picked });
    setBusy(null);
    if (!res.ok) { setLink(null); setNotice({ tone: 'critical', text: res.message }); return; }
    setLink(res.data);
    setNotice({ tone: 'success', text: 'Your file is ready (the link works for 5 minutes).' });
  }
  async function upload(event) {
    const zone = event.currentTarget;
    const files = [...(zone.files ?? [])];
    const clear = () => { try { zone.value = ''; } catch { /* the zone may already be gone */ } };
    if (!photoRow || files.length === 0) return;
    const room = 5 - photoRow.photos.length;
    if (files.length > room) { setNotice({ tone: 'warning', text: room > 0 ? `Only ${room} more photo(s) can be added to this issue.` : 'This issue already has 5 photos. Remove one first.' }); clear(); return; }
    setBusy('upload');
    let photos = photoRow.photos;
    const problems = [];
    for (const f of files) {
      const res = await uploadPhoto(photoRow.id, f);
      if (res.ok) photos = [...photos, res.data];
      else problems.push(`${f.name}: ${res.message}`);
    }
    setBusy(null);
    clear();
    patch(photoRow.id, { photos });
    setNotice(problems.length ? { tone: 'critical', text: problems.join(' ') } : { tone: 'success', text: `${files.length} photo(s) added to issue ${photoRow.id}.` });
  }
  async function removeOne(fileId) {
    setBusy(`photo:${fileId}`);
    const res = await deletePhoto(photoRow.id, fileId);
    setBusy(null);
    if (!res.ok) { setNotice({ tone: 'critical', text: res.message }); return; }
    patch(photoRow.id, { photos: photoRow.photos.filter((p) => p.id !== fileId) });
  }

  const first = data && data.total > 0 ? (query.all ? 1 : (data.page - 1) * data.size + 1) : 0;
  const last = data ? (query.all ? rows.length : Math.min(data.page * data.size, data.total)) : 0;
  const allPicked = rows.length > 0 && picked.length === rows.length;
  const toggle = (id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const pickList = (label, key, options, blank) => (
    <select aria-label={label} value={query[key]} onChange={(e) => change({ [key]: e.target.value })}>
      <option value="">{blank}</option>
      {options.map((o) => <option key={o} value={o}>{o}</option>)}
    </select>
  );

  return (
    <s-page inlineSize="large" heading={`Service Issue Report${byVendor ? ' By Vendor' : imagesOnly ? ' Images' : ''}`}>
      <s-button slot="secondary-actions" href="/dashboard">Dashboard</s-button>
      <s-button slot="primary-action" loading={(loading && busy === 'refresh') || undefined} onClick={async () => { setBusy('refresh'); try { await load(); } finally { setBusy(null); } }}>Refresh</s-button>
      {error && <s-banner tone="critical" heading="Could not load the list">{error}</s-banner>}
      {notice && (
        <s-banner tone={notice.tone} dismissible onDismiss={() => setNotice(null)}>
          {notice.text}
          {link && notice.tone === 'success' && notice.text.startsWith('Your file') && <s-link href={link.url} target="_blank">Download the file</s-link>}
        </s-banner>
      )}

      <ReportCss />
      {adding && (
        <s-section heading="Add New Service Issue">
          <s-stack direction="block" gap="base">
            <s-grid gridTemplateColumns="repeat(auto-fill, minmax(min(100%, 200px), 1fr))" gap="base">
              {COLUMNS.filter(([f]) => f !== 'finalPrice').map(([field, heading, kind]) => {
                const set = (v) => setForm((x) => ({ ...x, [field]: v }));
                const label = field === 'raisedDate' ? 'Date SO Raised' : field === 'item' ? 'Item (needed)' : heading;
                if (kind === 'date') return <s-date-field key={field} label={label} value={form[field] ?? ''} onChange={(e) => set(e.currentTarget.value)} />;
                if (kind === 'select') {
                  return (
                    <s-select key={field} label={label} value={form[field] ?? ''} onChange={(e) => set(e.currentTarget.value)}>
                      <s-option value="">Select</s-option>
                      {CHOICES[field].map((o) => <s-option key={o} value={o}>{o}</s-option>)}
                    </s-select>
                  );
                }
                return <s-text-field key={field} label={label} value={form[field] ?? ''} onInput={(e) => set(e.currentTarget.value)} />;
              })}
            </s-grid>
            <s-text color="subdued">Final Price is worked out as Price minus Discount. Name is you unless you type another.</s-text>
            <s-stack direction="inline" gap="base">
              <LegacyButton tone="navy" loading={busy === 'add' || undefined} disabled={!String(form.item ?? '').trim() || undefined} onClick={add}>Add</LegacyButton>
              <LegacyButton tone="navy" onClick={() => { setForm(BLANK()); setAdding(false); }}>Cancel</LegacyButton>
            </s-stack>
          </s-stack>
        </s-section>
      )}

      {photoRow && (
        <s-section heading={`Photos for issue ${photoRow.id}${photoRow.orderNo ? ` (order ${photoRow.orderNo})` : ''}`}>
          <s-stack direction="block" gap="base">
            {photoRow.photos.length === 0 && <s-text color="subdued">No photos yet.</s-text>}
            <s-stack direction="inline" gap="base">
              {photoRow.photos.map((p, i) => (
                <s-stack key={p.id} direction="block" gap="small-200" alignItems="center">
                  {p.url ? (
                    <s-link href={p.url} target="_blank"><s-thumbnail src={p.url} alt={`Photo ${i + 1}`} size="large" /></s-link>
                  ) : (
                    <s-text color="subdued">Processing…</s-text>
                  )}
                  <LegacyButton tone="red" loading={busy === `photo:${p.id}` || undefined} onClick={() => removeOne(p.id)} accessibilityLabel={`Remove photo ${i + 1}`}>Remove</LegacyButton>
                </s-stack>
              ))}
            </s-stack>
            {photoRow.photos.length < 5 && (
              <s-drop-zone label={`Add photos (up to ${5 - photoRow.photos.length} more, 20 MB each)`} accept="image/*" multiple disabled={busy === 'upload' || undefined} onChange={upload} />
            )}
            {busy === 'upload' && <s-text>Uploading…</s-text>}
            <s-text color="subdued">Photos are kept in the store's Files (Shopify admin, Content, Files). Removing one here deletes it there too.</s-text>
            <LegacyButton tone="navy" onClick={() => setPhotosFor(null)}>Close photos</LegacyButton>
          </s-stack>
        </s-section>
      )}

      <div className="lr-white" style={{ justifyContent: 'space-between' }}>
        <span style={{ fontSize: 14 }}>{data ? (data.total ? `${first} - ${last} Records Of ${data.total}` : '0 Records') : 'Loading...'}</span>
        {data && data.pageCount > 1 && <Pager page={data.page} pageCount={data.pageCount} all={query.all} onPage={(p) => setQuery((q) => ({ ...q, page: p, all: false }))} onAll={() => setQuery((q) => ({ ...q, all: true }))} />}
        <span />
      </div>

      <div className="lr-white">
        <input type="search" placeholder="Search order no, brand, item..." aria-label="Search" value={draft.q} onChange={(e) => { const v = e.target.value; setDraft((d) => ({ ...d, q: v })); }} onKeyDown={(e) => { if (e.key === 'Enter') search(); }} />
        <LegacyButton tone="navy" onClick={search}>Search</LegacyButton>
        <span style={{ flex: '1 1 auto' }} />
        {!readOnly && <LegacyButton tone="navy" onClick={() => setAdding((v) => !v)}>{adding ? 'Close Add New' : 'Add New'}</LegacyButton>}
        <LegacyButton tone="green" loading={busy === 'csv' || undefined} onClick={csv}>{picked.length ? `Download CSV (${picked.length} ticked)` : 'Download CSV'}</LegacyButton>
      </div>

      <div className="lr-white">
        <label className="lr-lab" htmlFor="sr-from">Date</label>
        <input id="sr-from" type="date" aria-label="Raised from" title="Raised from" value={draft.from} onChange={(e) => { const v = e.target.value; setDraft((d) => ({ ...d, from: v })); }} />
        <input type="date" aria-label="To" title="To" value={draft.to} onChange={(e) => { const v = e.target.value; setDraft((d) => ({ ...d, to: v })); }} />
        <LegacyButton tone="navy" onClick={search}>GO</LegacyButton>
        <span style={{ flex: '1 1 auto' }} />
        {byVendor && pickList('Vendor', 'vendor', data?.vendors ?? [], '-- Vendor --')}
        {pickList('Brand', 'brand', data?.brands ?? [], '-- Brand --')}
        {pickList('User', 'takenBy', data?.takers ?? [], '-- User --')}
        {pickList('Status', 'status', ['Open', 'Closed'], '-- Status --')}
        <button type="button" className="lr-reset" onClick={reset}>RESET &gt;&gt;</button>
      </div>

      {data && rows.length === 0 ? (
        <EmptyState title="No service issues" hint={readOnly ? 'Change the filters or press Reset.' : 'Press Add New to log one, or change the filters.'} />
      ) : (
        <div className="lr-wrap">
          <table className="lr-tbl">
            <thead>
              <tr>
                <th><input type="checkbox" aria-label="Tick all on this page" checked={allPicked} onChange={() => setPicked(allPicked ? [] : rows.map((r) => r.id))} /></th>
                {COLUMNS.map(([field, heading]) => <th key={field}>{heading}</th>)}
                {byVendor && <th>Vendor</th>}
                <th>Images</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="lr-id">
                    <input type="checkbox" aria-label={`Tick issue ${r.id}`} checked={picked.includes(r.id)} onChange={() => toggle(r.id)} /><br />{r.id}
                    {!readOnly && r.orderId && <><br /><s-link href={orderUrl(r.orderId)}>Order</s-link><OrderTab gid={r.orderId} /></>}
                  </td>
                  {COLUMNS.map(([field, heading, kind, width]) => (
                    <td key={field} style={readOnly ? undefined : { padding: 6 }}>
                      {readOnly ? <ReadCell row={r} field={field} kind={kind} /> : <Cell row={r} field={field} heading={heading} kind={kind} width={width} busy={busy} onSave={saveField} />}
                    </td>
                  ))}
                  {byVendor && <td>{r.vendor ? <span className="lr-pill vendor">{r.vendor}</span> : <span className="lr-none">—</span>}</td>}
                  <td>
                    <Thumbs photos={r.photos} />
                    {!readOnly && <div style={{ marginTop: 6 }}><LegacyButton tone={photosFor === r.id ? 'navy' : 'grey'} onClick={() => { const open = photosFor !== r.id; setPhotosFor(open ? r.id : null); if (open) window.scrollTo({ top: 0, behavior: 'smooth' }); }}>{`Photos (${r.photos.length})`}</LegacyButton></div>}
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
