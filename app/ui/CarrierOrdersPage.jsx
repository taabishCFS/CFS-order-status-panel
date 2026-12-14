import LegacyButton from './LegacyButton.jsx';
import { useCallback, useEffect, useState } from 'react';
import OrderTab from './OrderTab.jsx';
import { labelFor } from '../../extensions/cfs-order-status/src/statuses';
import EmptyState from './EmptyState.jsx';
import Pager from './Pager.jsx';
import { useFollowUp } from './DeliveryFollowUp.jsx';
import { callBulkEmail } from './bulkEmail';
import { DELIVERY_UPDATE_MESSAGE, DELIVERY_UPDATE_SUBJECT } from './maxpro';
import { formatDate, formatMoney, rangeText, statusTone } from './orderList';
import { COLUMN_NAMES, PAGES, carrierLink, loadCarrier } from './carrierOrders';
const RED = { color: '#d72c0d' }; // the old pages show a balance owed in red; the tone prop alone does not colour text or links here

const orderUrl = (gid) => `/orders/${gid.split('/').pop()}`;
const dmy = (iso) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '');

function cellFor(column, r, page) {
  switch (column) {
    case 'orderDate': return formatDate(r.orderDate);
    case 'orderNo': return <><s-link href={orderUrl(r.orderId)} tone={page.columns.includes('balance') && r.balanceMinor > 0 ? 'critical' : undefined}>{page.columns.includes('balance') && r.balanceMinor > 0 ? <span style={RED}>{r.orderName}</span> : r.orderName}</s-link><OrderTab gid={r.orderId} /></>;
    case 'brand': return r.brand;
    case 'postcode': return r.postcode;
    case 'item': return r.size ? <s-stack direction="block" gap="small-500"><s-text>{r.product}</s-text><s-text color="subdued">{r.size}</s-text></s-stack> : r.product;
    case 'code': return r.code;
    case 'qty': return r.quantity;
    case 'custDate': return dmy(r.custDate) || '—';
    case 'expDate': return dmy(r.expectedDate) || '—';
    case 'delDate': return dmy(r.date) || '—';
    case 'van': return r.van;
    case 'driver': return r.driver;
    case 'drop': return r.drop ? `Drop ${r.drop}` : '';
    case 'slot': return r.slot;
    case 'delType': return r.deliveryType;
    case 'confirm': return <ConfirmCell r={r} />;
    case 'status': return r.lineStatusId != null ? <s-badge tone={statusTone(r.lineStatusId)}>{labelFor(r.lineStatusId)}</s-badge> : '';
    case 'emailed': return r.emailed ? 'Yes' : 'No';
    case 'balance': return r.balanceMinor > 0 ? <s-text tone="critical"><span style={RED}>{formatMoney(r.balanceMinor, 'GBP')}</span></s-text> : '';
    case 'instockDate': return dmy(r.stockedDate) || '—';
    case 'bookingStatus': return r.bookingStatus;
    case 'allStatus': return <s-stack direction="inline" gap="small-500">{r.allStatuses.map((id, i) => (id != null ? <s-badge key={i} tone={statusTone(id)}>{labelFor(id)}</s-badge> : null))}</s-stack>;
    case 'total': return formatMoney(r.amountMinor, 'GBP');
    default: return '';
  }
}

// Del.Confirm: the customer's (or staff's) answer, Not Confirmed while a dated delivery has none, and the customer's note.
function ConfirmCell({ r }) {
  const badge = r.confirmed === 'confirmed' ? <s-badge tone="success">Confirmed</s-badge> : r.confirmed === 'declined' ? <s-badge tone="critical">Declined</s-badge> : r.date ? <s-badge tone="warning">Not Confirmed</s-badge> : null;
  if (!r.confirmNote) return badge ?? '';
  return <s-stack direction="block" gap="small-500">{badge}<s-text color="subdued">{r.confirmNote}</s-text></s-stack>;
}

// The Carrier Deliveries pages, laid out like the old ones: filters, a list of lines, a delivery-update email to the ticked
// customers and a download of everything shown. `carrier` picks the page: tnt, pallet, furdeco, dhd, white-glove or allocated.
export default function CarrierOrdersPage({ carrier }) {
  const page = PAGES[carrier];
  const start = { key: carrier, q: '', brand: '', van: '', from: '', to: '', pay: '', page: 1, all: false };
  const [draft, setDraft] = useState(start);
  const [applied, setApplied] = useState(start);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [link, setLink] = useState(null);
  const [loading, setLoading] = useState(false);
  const [refreshClicked, setRefreshClicked] = useState(false); // so only Refresh spins when it is pressed, not on other reloads
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState(new Set());
  const [mailOpen, setMailOpen] = useState(false);
  const [subject, setSubject] = useState(DELIVERY_UPDATE_SUBJECT);
  const [message, setMessage] = useState(DELIVERY_UPDATE_MESSAGE);
  const [preview, setPreview] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await loadCarrier(applied);
    setLoading(false);
    if (res.ok) { setData(res.data); setError(null); } else setError(res.message);
  }, [applied]);
  useEffect(() => { load(); }, [load]);

  const rows = data?.rows ?? [];
  const allPicked = rows.length > 0 && rows.every((r) => picked.has(r.lineId));
  const tick = (id, on) => setPicked((p) => { const n = new Set(p); if (on) n.add(id); else n.delete(id); return n; });
  const go = (extra = {}) => { setApplied({ ...draft, page: 1, all: false, ...extra }); setPicked(new Set()); setLink(null); };
  const reset = () => { setDraft(start); setApplied(start); setPicked(new Set()); setLink(null); };
  const lineIds = [...picked];
  const followUp = useFollowUp({ lineIds, page: carrier, onDone: (n, reload) => { setLink(null); setNotice(n); if (reload) { setPicked(new Set()); load(); } } });
  const hasFollowUp = carrier !== 'instock';

  async function download(print = false) {
    if (data && data.total === 0) { setLink(null); setNotice({ tone: 'warning', text: 'Nothing to download: no records match.' }); return; }
    if (page.exportTicked && picked.size === 0) { setLink(null); setNotice({ tone: 'warning', text: 'Please Select Record(s) to Export.' }); return; }
    setBusy(print ? 'pdf' : 'csv');
    const res = await carrierLink(page.exportTicked ? { ...applied, lines: [...picked] } : applied, undefined, print);
    setBusy(false);
    if (!res.ok) { setNotice({ tone: 'critical', text: res.message }); return; }
    setLink(res.data);
    setNotice({ tone: 'success', text: print ? 'Your PDF page is ready (the link works for 5 minutes). It opens the print box: choose Save as PDF.' : 'Your file is ready (the link works for 5 minutes).' });
  }

  useEffect(() => {
    if (!mailOpen) return undefined;
    if (lineIds.length === 0) { setMailOpen(false); return undefined; }
    let current = true;
    setPreview(null);
    callBulkEmail({ lineIds, subject, message, key: 'preview', dryRun: true }).then((r) => { if (current) setPreview(r); });
    return () => { current = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mailOpen, picked]);

  async function sendMail() {
    setBusy('mail');
    const res = await callBulkEmail({ lineIds, subject, message, key: crypto.randomUUID(), dryRun: false, markEmailed: carrier === 'tnt' });
    setBusy(false);
    if (!res.ok) { setNotice({ tone: 'critical', text: res.message }); return; }
    const skipped = res.withoutEmail > 0 ? ` ${res.withoutEmail} order${res.withoutEmail === 1 ? ' has' : 's have'} no email address and ${res.withoutEmail === 1 ? 'was' : 'were'} skipped.` : '';
    setNotice({ tone: 'success', text: `${res.customers} email${res.customers === 1 ? '' : 's'} queued for ${res.orders} order${res.orders === 1 ? '' : 's'}.${skipped} Each order's Emails section shows the result.` });
    setMailOpen(false);
    await load();
  }

  return (
    <s-page inlineSize="large" heading={`${page.title}${data ? ` : (${data.total})` : ''}`}>
      <s-button slot="secondary-actions" href="/dashboard">Dashboard</s-button>
      <s-button slot="secondary-actions" href="/delivery-booked">Delivery Booked</s-button>
      <s-button slot="primary-action" onClick={async () => { setRefreshClicked(true); try { await load(); } finally { setRefreshClicked(false); } }} loading={(loading && refreshClicked) || undefined}>Refresh</s-button>
      {error && <s-banner tone="critical" heading="Could not load the list">{error}</s-banner>}
      {notice && (
        <s-banner tone={notice.tone} dismissible onDismiss={() => setNotice(null)}>
          {notice.text}
          {link && notice.tone === 'success' && notice.text.startsWith('Your ') && <s-link href={link.url} target="_blank">{page.pdf && notice.text.startsWith('Your PDF') ? 'Open the PDF' : 'Download the file'}</s-link>}
        </s-banner>
      )}

      <s-section>
        <s-stack gap="base">
          <s-stack direction="inline" gap="base" alignItems="center" justifyContent="space-between">
            <s-text>{data ? rangeText(data.page, data.size, data.total, applied.all) : 'Loading...'}</s-text>
            {data && data.pageCount > 1 && <Pager page={data.page} pageCount={data.pageCount} all={applied.all} onPage={(p) => setApplied({ ...applied, page: p, all: false })} onAll={() => setApplied({ ...applied, all: true })} />}
          </s-stack>

          {(page.brand || page.van || page.dates || page.search || page.pay) && (
            <s-stack direction="inline" gap="base" alignItems="end">
              {page.brand && (
                <s-select label="Brand / vendor" value={draft.brand} onChange={(e) => setDraft({ ...draft, brand: e.currentTarget.value })}>
                  <s-option value="">All brands</s-option>
                  {(data?.brands ?? []).map((b) => <s-option key={b} value={b}>{b}</s-option>)}
                </s-select>
              )}
              {page.van && (
                <s-select label="Van" value={draft.van} onChange={(e) => setDraft({ ...draft, van: e.currentTarget.value })}>
                  <s-option value="">All Van</s-option>
                  {(data?.vans ?? []).map((v) => <s-option key={v.id} value={v.id}>{v.name}</s-option>)}
                </s-select>
              )}
              {page.pay && (
                <s-select label="Payment" value={draft.pay} onChange={(e) => setDraft({ ...draft, pay: e.currentTarget.value })}>
                  <s-option value="">--- Payment ---</s-option>
                  <s-option value="FULL">Without Balance</s-option>
                  <s-option value="PART">With Balance</s-option>
                </s-select>
              )}
              {page.dates && <s-date-field label="Delivery date from" value={draft.from} onChange={(e) => setDraft({ ...draft, from: e.currentTarget.value })} />}
              {page.dates && <s-date-field label="To" value={draft.to} onChange={(e) => setDraft({ ...draft, to: e.currentTarget.value })} />}
              {page.search && <s-search-field label="Search" placeholder="Order No., postcode or email" value={draft.q} onInput={(e) => setDraft({ ...draft, q: e.currentTarget.value })} onKeyDown={(e) => { if (e.key === 'Enter') go(); }} />}
              <LegacyButton tone="navy" onClick={() => go()}>GO</LegacyButton>
              {page.dates && <LegacyButton tone="navy" onClick={() => { setDraft({ ...draft, from: '', to: '' }); go({ from: '', to: '' }); }}>All dates</LegacyButton>}
              <LegacyButton tone="navy" onClick={reset}>RESET</LegacyButton>
            </s-stack>
          )}

          <s-stack direction="inline" gap="base" alignItems="center">
            {page.emailLabel && <LegacyButton tone="navy" disabled={picked.size === 0 || undefined} onClick={() => { setNotice(null); setMailOpen(true); }}>{page.emailLabel}</LegacyButton>}
            {page.pdf && <LegacyButton tone="navy" disabled={busy || undefined} loading={busy === 'pdf' || undefined} onClick={() => download(true)}>Download PDF</LegacyButton>}
            <LegacyButton tone="navy" disabled={busy || undefined} loading={busy === 'csv' || undefined} onClick={() => download(false)}>Download CSV</LegacyButton>
            {hasFollowUp && followUp.buttons}
          </s-stack>
        </s-stack>
      </s-section>
      {hasFollowUp && followUp.panel}

      {mailOpen && page.emailLabel && (
        <s-section heading={page.emailLabel}>
          <s-stack direction="block" gap="base">
            <s-text>One delivery update per customer, covering all the selected lines they have.</s-text>
            {!preview && <s-text>Checking recipients…</s-text>}
            {preview && !preview.ok && <s-banner tone="warning">{preview.message}</s-banner>}
            {preview?.ok && (
              <s-stack direction="block" gap="small-300">
                <s-text type="strong">Recipients ({preview.customers})</s-text>
                {preview.recipients.slice(0, 20).map((r) => <s-text key={r.email}>{r.name} · {r.email} · {r.orders.join(', ')}</s-text>)}
                {preview.recipients.length > 20 && <s-text color="subdued">and {preview.recipients.length - 20} more</s-text>}
                {preview.withoutEmail > 0 && <s-text color="subdued">{preview.withoutEmail} selected order{preview.withoutEmail === 1 ? ' has' : 's have'} no email address and will be skipped.</s-text>}
              </s-stack>
            )}
            <s-text-field label="Email subject" value={subject} onInput={(e) => setSubject(e.currentTarget.value)} />
            <s-text-area label="Message" rows={10} value={message} onInput={(e) => setMessage(e.currentTarget.value)} />
            <s-text color="subdued">Placeholders: {'{{customer_name}}'}, {'{{order_numbers}}'}</s-text>
            <s-stack direction="inline" gap="small">
              <LegacyButton tone="navy" disabled={!preview?.ok || !message.trim() || busy || undefined} loading={busy === 'mail' || undefined} onClick={sendMail}>
                {preview?.ok ? `Send ${preview.customers} email${preview.customers === 1 ? '' : 's'}` : 'Send Updates'}
              </LegacyButton>
              <LegacyButton tone="navy" disabled={busy || undefined} onClick={() => setMailOpen(false)}>Cancel</LegacyButton>
            </s-stack>
          </s-stack>
        </s-section>
      )}

      <s-section padding="none">
        {data && rows.length === 0 ? (
          <EmptyState title="Nothing here" hint="No lines match. Change the filters and press GO, or press RESET." />
        ) : (
          <s-table>
            <s-table-header-row>
              <s-table-header><s-checkbox label="Select all" labelAccessibilityVisibility="exclusive" checked={allPicked} onChange={(e) => setPicked(e.currentTarget.checked ? new Set(rows.map((r) => r.lineId)) : new Set())} /></s-table-header>
              {page.columns.map((c) => <s-table-header key={c} listSlot={c === 'orderNo' ? 'primary' : undefined} format={c === 'qty' || c === 'total' ? 'numeric' : undefined}>{COLUMN_NAMES[c]}</s-table-header>)}
            </s-table-header-row>
            <s-table-body>
              {rows.map((r) => (
                <s-table-row key={r.lineId}>
                  <s-table-cell><s-checkbox label={`Select ${r.orderName} ${r.product}`} labelAccessibilityVisibility="exclusive" checked={picked.has(r.lineId)} onChange={(e) => tick(r.lineId, e.currentTarget.checked)} /></s-table-cell>
                  {page.columns.map((c) => <s-table-cell key={c}>{cellFor(c, r, page)}</s-table-cell>)}
                </s-table-row>
              ))}
            </s-table-body>
          </s-table>
        )}
      </s-section>
    </s-page>
  );
}
