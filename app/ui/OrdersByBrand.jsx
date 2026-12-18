import LegacyButton from './LegacyButton.jsx';
import { useCallback, useEffect, useMemo, useState } from 'react';
import OrderTab from './OrderTab.jsx';
import ProformaUpload from './ProformaUpload.jsx';
import { resolveActor } from '../../extensions/cfs-order-status/src/identity';
import { useStaff } from './useStaff';
import { STATUSES, labelFor, statusById } from '../../extensions/cfs-order-status/src/statuses';
import { bulkChangeStatus, bulkExpectedDate, groupByOrder } from './bulk';
import { DEFAULT_MESSAGE, DEFAULT_SUBJECT, callBulkEmail } from './bulkEmail';
import { loadBrands, loadExportLink, loadLineList } from './listApi';
import { LegacyBarCss } from './LegacyBar.jsx';
import EmptyState from './EmptyState.jsx';
import ProcessOrderButton from './ProcessOrderButton.jsx';
import { formatDate, formatMoney, lineTitle, matchesFind, stockBadge, toggleAll, toggleOne } from './orderList';
import { RED } from './toneStyle';
import { statusColour } from './brandRow';
import SiteMark from './SiteMark.jsx';
import { useSiteLogos } from './siteLogos';
import { orderLabel } from './orderLabel';
import { orderPath } from './orderLink';

const orderUrl = (gid) => `/orders/${gid.split('/').pop()}`;
const dmy = (d) => (d ? d.split('-').reverse().join('/') : '');

// Orders by Brand: one row per order line. Filters run on the backend, so they cover every order.
export default function OrdersByBrand({ initialStatusId = null, title = null }) {
  const logos = useSiteLogos();
  const [applied, setApplied] = useState({ brand: '', statusId: initialStatusId, from: '', to: '', insurance: false, page: 1, all: true });
  const [draft, setDraft] = useState({ brand: '', statusId: initialStatusId === null ? '' : String(initialStatusId), from: '', to: '' });
  const [brands, setBrands] = useState([]);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshClicked, setRefreshClicked] = useState(false); // so only Refresh spins when it is pressed, not on other reloads
  const [error, setError] = useState(null);
  const [picked, setPicked] = useState(() => new Set());
  const [find, setFind] = useState('');
  // undefined while checking, null when Shopify will not say who is signed in
  const staff = useStaff();
  const [name, setName] = useState('');
  const [bulkDate, setBulkDate] = useState('');
  const [working, setWorking] = useState(false);
  const [report, setReport] = useState(null);
  const [exporting, setExporting] = useState(null); // 1, 2 or 3 while a download link is being prepared
  const [exportNote, setExportNote] = useState(null); // { tone, text, link? }
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkSubject, setBulkSubject] = useState(DEFAULT_SUBJECT);
  const [bulkMessage, setBulkMessage] = useState(DEFAULT_MESSAGE);
  const [bulkPreview, setBulkPreview] = useState(null); // { ok, ... } from a preview call, or null while loading
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkNote, setBulkNote] = useState(null); // { tone, text }


  useEffect(() => { loadBrands().then((r) => r.ok && setBrands(r.brands)); }, []);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await loadLineList(applied);
    if (res.ok) { setData(res.data); setError(null); } else setError(res.message);
    setPicked(new Set());
    setLoading(false);
  }, [applied]);

  useEffect(() => { load(); }, [load]);

  const go = (extra = {}) => setApplied((a) => ({ ...a, brand: draft.brand, statusId: draft.statusId === '' ? null : Number(draft.statusId), from: draft.from, to: draft.to, page: 1, all: true, ...extra }));
  const rows = useMemo(() => data?.rows ?? [], [data]);
  const [found, setFound] = useState(null); // the line "Find Next" is on

  // Like the old page: nothing is hidden, Find Next moves to the next line that matches and marks it.
  function findNext() {
    if (!find.trim()) return;
    const hits = rows.filter((r) => matchesFind(r, find));
    const next = hits[(hits.findIndex((r) => r.lineId === found) + 1) % hits.length];
    setFound(next?.lineId ?? null);
    if (next) document.getElementById(`line-${next.lineId}`)?.scrollIntoView({ block: 'center' });
  }
  const mine = rows; // every line can be ticked; the server acts on the store that owns it and refuses a mix of stores
  const allPicked = mine.length > 0 && mine.every((r) => picked.has(r.lineId));
  const summary = data?.summary ?? { lines: 0, orders: 0, units: 0 };
  const orderNames = useMemo(() => new Map((data?.rows ?? []).map((r) => [r.orderId, r.orderName])), [data]);

  // Saves the ticked lines order by order, then says what was saved and what was not.
  async function runBulk(run, doneText) {
    let actor;
    try {
      actor = resolveActor(staff ?? null, name);
    } catch (e) {
      setReport({ tone: 'warning', heading: e.message, failed: [] });
      return;
    }
    setWorking(true);
    setReport(null);
    const result = await run(groupByOrder(data?.rows ?? [], picked), actor);
    setWorking(false);
    const failed = result.failed.map((f) => ({ name: orderNames.get(f.orderId) ?? f.orderId, message: f.message }));
    setReport({
      tone: failed.length ? 'warning' : 'success',
      heading: `${doneText}: saved ${result.saved.length} order${result.saved.length === 1 ? '' : 's'}${failed.length ? `, ${failed.length} failed` : ''}.`,
      failed,
    });
    await load();
  }

  // Asks for a download link covering every line the filters match (not just this page). The link opens in a new tab.
  async function download(kind) {
    if (data && data.total === 0) { setExportNote({ tone: 'warning', text: 'Nothing to download: no records match.' }); return; }
    setExporting(kind);
    setExportNote(null);
    const res = await loadExportLink(kind, applied);
    setExporting(null);
    if (!res.ok) { setExportNote({ tone: 'critical', text: res.message }); return; }
    setExportNote({ tone: 'success', text: `Export ${kind} is ready (up to 5,000 lines, the link works for 5 minutes).`, link: res.data });
  }

  // Who would be emailed for the ticked lines (a preview: nothing is sent).
  useEffect(() => {
    if (!bulkOpen) return undefined;
    if (picked.size === 0) { setBulkOpen(false); return undefined; }
    let current = true;
    setBulkPreview(null);
    callBulkEmail({ lineIds: [...picked], subject: bulkSubject, message: bulkMessage, key: 'preview', dryRun: true }).then((r) => { if (current) setBulkPreview(r); });
    return () => { current = false; };
  }, [bulkOpen, picked]);

  async function sendBulk() {
    setBulkBusy(true);
    setBulkNote(null);
    const res = await callBulkEmail({ lineIds: [...picked], subject: bulkSubject, message: bulkMessage, key: crypto.randomUUID(), dryRun: false });
    setBulkBusy(false);
    if (!res.ok) { setBulkNote({ tone: 'critical', text: res.message }); return; }
    const skipped = res.withoutEmail ? ` ${res.withoutEmail} order${res.withoutEmail === 1 ? ' has' : 's have'} no email address and got nothing.` : '';
    setBulkNote({ tone: 'success', text: `${res.customers} email${res.customers === 1 ? '' : 's'} queued for ${res.orders} order${res.orders === 1 ? '' : 's'}.${skipped} Each order's Emails section shows the result.` });
    setBulkOpen(false);
  }

  const noneTicked = picked.size === 0;
  // Like the old page: choosing a status in the table heading changes the ticked lines at once.
  const saveStatus = (value) => runBulk((groups, actor) => bulkChangeStatus({ groups, status: statusById(Number(value)), actor, allLineIds: new Map((data?.rows ?? []).map((r) => [r.orderId, r.orderLineIds])) }), 'Status changed');
  const saveDate = () => runBulk((groups, actor) => bulkExpectedDate({ groups, date: bulkDate || null, actor }), 'Expected date saved');

  return (
    <s-page inlineSize="large" heading={title ? `${title} : (${summary.lines})` : lineTitle(applied.brand, summary.lines)}>
      <s-button slot="secondary-actions" href="/dashboard">Dashboard</s-button>
      <s-button slot="secondary-actions" href="/">By Order</s-button>
      <s-button slot="secondary-actions" href="/refunds">Refund Orders List</s-button>
      <s-button slot="secondary-actions" href="/reports">Reports</s-button>
      <s-button slot="secondary-actions" href="/email-templates">Email templates</s-button>
      <s-button slot="primary-action" onClick={async () => { setRefreshClicked(true); try { await load(); } finally { setRefreshClicked(false); } }} loading={(loading && refreshClicked) || undefined}>Refresh</s-button>

      {error && <s-banner tone="critical" heading="Could not load lines">{error}</s-banner>}
      {data?.capped && <s-banner tone="warning">Showing the newest 5,000 of {summary.lines} lines. Narrow the filters to see the rest.</s-banner>}

      <LegacyBarCss />
      <div className="cfs-barwrap">
        <div className="cfs-bar">
          <select aria-label="Brand" value={draft.brand} onChange={(e) => setDraft({ ...draft, brand: e.target.value })}>
            <option value="">All brands</option>
            {brands.map((b) => <option key={b} value={b}>{b}</option>)}
          </select>
          <select aria-label="Order status" value={draft.statusId} onChange={(e) => setDraft({ ...draft, statusId: e.target.value })}>
            <option value="">--Filter By Order Status--</option>
            {STATUSES.map((s) => <option key={s.id} value={String(s.id)}>{s.label}</option>)}
          </select>
          <input type="date" aria-label="From" value={draft.from} onChange={(e) => setDraft({ ...draft, from: e.target.value })} />
          <input type="date" aria-label="To" value={draft.to} onChange={(e) => setDraft({ ...draft, to: e.target.value })} />
          <LegacyButton tone="green" onClick={() => go()}>GO</LegacyButton>
          <LegacyButton tone="navy" disabled={exporting !== null || undefined} loading={exporting === 1 || undefined} title="Cost and sale prices" onClick={() => download(1)}>Export</LegacyButton>
          <LegacyButton tone="red" disabled={exporting !== null || undefined} loading={exporting === 2 || undefined} title="Chase-up sheet" onClick={() => download(2)}>Export-2</LegacyButton>
          <LegacyButton tone="green" disabled={exporting !== null || undefined} loading={exporting === 3 || undefined} title="Ordering sheet" onClick={() => download(3)}>Export-3</LegacyButton>
        </div>
        <div className="cfs-bar cfs-band">
          <LegacyButton tone="navy" href="/">By Order</LegacyButton>
          <LegacyButton tone={applied.insurance ? 'navy' : 'grey'} onClick={() => go({ insurance: !applied.insurance })}>Insurance</LegacyButton>
          <ProcessOrderButton lineIds={[...picked]} disabled={noneTicked || working} onDone={load} />
          <ProformaUpload lineIds={[...picked]} disabled={noneTicked || working} onDone={load} />
          <span className="cfs-grow" />
          <span className="cfs-sel">{picked.size} line{picked.size === 1 ? '' : 's'} selected</span>
          <LegacyButton tone="green" disabled={noneTicked || undefined} onClick={() => { setBulkNote(null); setBulkOpen(true); }}>Send Bulk Email</LegacyButton>
          <input type="date" aria-label="Expected date" value={bulkDate} onChange={(e) => setBulkDate(e.target.value)} />
          <LegacyButton tone="navy" disabled={noneTicked || working || staff === undefined || undefined} onClick={saveDate}>Save Expt.Date</LegacyButton>
          {staff === null && <input type="text" placeholder="Your name (not verified)" aria-label="Your name (not verified)" value={name} onChange={(e) => setName(e.target.value)} />}
        </div>
        <div className="cfs-bar">
          <span className="cfs-stat"><b>{summary.lines}</b>lines</span>
          <span className="cfs-stat"><b>{summary.orders}</b>orders</span>
          <span className="cfs-stat"><b>{summary.units}</b>units</span>
          <span className="cfs-hint">{data ? 'No pagination' : 'Loading...'}</span>
          <span className="cfs-grow" />
          <span className="cfs-lab">Find in loaded lines</span>
          <input type="search" placeholder="Order, product or code" aria-label="Find in loaded lines" value={find} onChange={(e) => { setFind(e.target.value); setFound(null); }} onKeyDown={(e) => e.key === 'Enter' && findNext()} />
          <LegacyButton tone="grey" onClick={findNext}>Find Next</LegacyButton>
        </div>
      </div>

      {exportNote && (
        <s-banner tone={exportNote.tone} dismissible onDismiss={() => setExportNote(null)}>
          {exportNote.text}
          {exportNote.link && <s-link href={exportNote.link.url} target="_blank">Download {exportNote.link.filename}</s-link>}
        </s-banner>
      )}

      {report && (
        <s-banner tone={report.tone} heading={report.heading} dismissible onDismiss={() => setReport(null)}>
          {report.failed.map((f) => <s-paragraph key={f.name}>{f.name}: {f.message}</s-paragraph>)}
        </s-banner>
      )}

      {bulkNote && <s-banner tone={bulkNote.tone} dismissible onDismiss={() => setBulkNote(null)}>{bulkNote.text}</s-banner>}
      {bulkOpen && (
        <s-section heading="Send Bulk Email">
          <s-stack direction="block" gap="base">
            <s-text>One email per customer. The selected order numbers are included in their message.</s-text>
            {!bulkPreview && <s-text>Checking recipients…</s-text>}
            {bulkPreview && !bulkPreview.ok && <s-banner tone="warning">{bulkPreview.message}</s-banner>}
            {bulkPreview?.ok && (
              <s-stack direction="block" gap="small-300">
                <s-text type="strong">Recipients ({bulkPreview.customers})</s-text>
                {bulkPreview.recipients.slice(0, 20).map((r) => (
                  <s-text key={r.email}>{r.name} · {r.email} · {r.orders.join(', ')}</s-text>
                ))}
                {bulkPreview.recipients.length > 20 && <s-text color="subdued">and {bulkPreview.recipients.length - 20} more</s-text>}
                {bulkPreview.withoutEmail > 0 && <s-text color="subdued">{bulkPreview.withoutEmail} selected order{bulkPreview.withoutEmail === 1 ? ' has' : 's have'} no email address and will be skipped.</s-text>}
              </s-stack>
            )}
            <s-text-field label="Email subject" value={bulkSubject} onInput={(e) => setBulkSubject(e.currentTarget.value)} />
            <s-text-area label="Message" rows={10} value={bulkMessage} onInput={(e) => setBulkMessage(e.currentTarget.value)} />
            <s-text color="subdued">Placeholders: {'{{customer_name}}'}, {'{{order_numbers}}'}</s-text>
            <s-stack direction="inline" gap="small">
              <LegacyButton tone="navy" disabled={!bulkPreview?.ok || !bulkMessage.trim() || bulkBusy || staff === undefined || undefined} loading={bulkBusy || undefined} onClick={sendBulk}>
                {bulkPreview?.ok ? `Send ${bulkPreview.customers} email${bulkPreview.customers === 1 ? '' : 's'}` : 'Send Updates'}
              </LegacyButton>
              <LegacyButton tone="navy" disabled={bulkBusy || undefined} onClick={() => setBulkOpen(false)}>Cancel</LegacyButton>
            </s-stack>
          </s-stack>
        </s-section>
      )}

      <div className="cfs-tblwrap">
        <table className="cfs-tbl">
          <thead>
            <tr>
              <th className="ctr"><input type="checkbox" aria-label="Select all" checked={allPicked} onChange={() => setPicked(toggleAll(picked, mine))} /></th>
              <th>Site</th>
              <th>Order No</th>
              <th>Brand</th>
              <th>Product</th>
              <th>Code</th>
              <th>Exp. Delivery</th>
              <th className="ctr">Qty.</th>
              <th className="num">Sold Price</th>
              <th>Order Date</th>
              <th className="ctr">Supp.Invoice Paid?</th>
              <th className="ctr">
                <select aria-label="Change status" value="" disabled={noneTicked || working || staff === undefined} title={noneTicked ? 'Tick at least one line first' : undefined} onChange={(e) => e.target.value && saveStatus(e.target.value)} style={{ height: 34, minWidth: 190, fontWeight: 700 }}>
                  <option value="">{working ? 'SAVING...' : 'CHANGE STATUS'}</option>
                  {STATUSES.map((st) => <option key={st.id} value={String(st.id)}>{st.label}</option>)}
                </select>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const stock = stockBadge(r);
              const status = r.lineStatusId != null ? labelFor(r.lineStatusId) : 'Not set';
              return (
                <tr key={r.lineId} id={`line-${r.lineId}`} style={found === r.lineId ? { background: '#fff6c2' } : undefined}>
                  <td className="ctr">
                    <input type="checkbox" aria-label={`Select ${r.product}`} checked={picked.has(r.lineId)} onChange={() => setPicked(toggleOne(picked, r.lineId))} />
                    <div>{r.lineId.split('/').pop()}</div>
                  </td>
                  <td className="ctr"><SiteMark code={r.site} logos={logos} /></td>
                  <td>{r.viewOnly ? <><s-link href={orderPath(r.orderId, r.shop)}>{orderLabel(r.site, r.orderName)}</s-link><OrderTab gid={r.orderId} /></> : <><s-link href={orderUrl(r.orderId)}>{r.partlyPaid ? <span style={RED}>{orderLabel(r.site, r.orderName)}</span> : orderLabel(r.site, r.orderName)}</s-link><OrderTab gid={r.orderId} /></>}</td>
                  <td className="ctr">{r.brand === 'Unmapped' ? <s-badge tone="warning">No vendor</s-badge> : r.brand}</td>
                  <td>{r.product}{r.variantTitle && r.variantTitle !== 'Default Title' && <div className="small">{r.variantTitle}</div>}</td>
                  <td>{r.sku}</td>
                  <td>{dmy(r.expectedDate)}</td>
                  <td className="ctr">{r.quantity}</td>
                  <td className="num"><b>{formatMoney(r.priceMinor, r.currency)}</b></td>
                  <td>{formatDate(r.orderCreatedAt)}</td>
                  <td className="ctr"><span className={r.supplierInvoicePaid ? 'red' : 'green'}>{r.supplierInvoicePaid ? 'Yes' : 'No'}</span></td>
                  <td className="ctr">
                    <span style={{ display: 'inline-block', padding: '3px 8px', borderRadius: 3, background: statusColour(status), color: '#fff', fontWeight: 700, fontSize: 11, textTransform: 'uppercase' }}>{status}</span>
                    {stock && <div style={{ marginTop: 4 }}><s-badge tone={stock.tone}>{stock.text}</s-badge></div>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!loading && rows.length === 0 && !error && <EmptyState title="No lines match" hint="Change the brand, status or dates and press GO." />}
      </div>
      {loading && !data && <s-spinner accessibilityLabel="Loading lines" />}
    </s-page>
  );
}
