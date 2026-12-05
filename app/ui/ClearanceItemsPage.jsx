import LegacyButton from './LegacyButton.jsx';
import { useCallback, useEffect, useRef, useState } from 'react';
import OrderTab from './OrderTab.jsx';
import { STATUSES, labelFor } from '../../extensions/cfs-order-status/src/statuses';
import EmptyState from './EmptyState.jsx';
import Pager from './Pager.jsx';
import { formatDate, statusTone } from './orderList';
import { STORE, clearanceLink, loadClearance } from './clearanceItems';

const orderUrl = (gid) => `/orders/${gid.split('/').pop()}`;
const dmy = (d) => (d ? d.split('-').reverse().join('/') : '');
const byLabel = [...STATUSES].sort((a, b) => a.label.localeCompare(b.label));

// Clearance Ordered Items (old Stock menu): every ordered item whose name contains "Clearance".
export default function ClearanceItemsPage() {
  const [query, setQuery] = useState({ brand: '', status: '', q: '', page: 1, all: false });
  const [draftQ, setDraftQ] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [link, setLink] = useState(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(null); // 'refresh' | 'csv'

  const latest = useRef(0);
  const load = useCallback(async () => {
    const mine = ++latest.current;
    setLoading(true);
    const res = await loadClearance(query);
    if (mine !== latest.current) return;
    setLoading(false);
    if (res.ok) { setData(res.data); setError(null); } else setError(res.message);
  }, [query]);
  useEffect(() => { load(); }, [load]);

  const rows = data?.rows ?? [];
  const change = (next) => { setLink(null); setQuery((q) => ({ ...q, page: 1, all: false, ...next })); };
  const heading = query.brand === STORE ? 'Store Orders' : query.brand || 'All Brands';

  async function csv() {
    setBusy('csv');
    const res = await clearanceLink(query);
    setBusy(null);
    if (!res.ok) { setLink(null); setNotice({ tone: 'critical', text: res.message }); return; }
    setLink(res.data);
    setNotice({ tone: 'success', text: 'Your file is ready (the link works for 5 minutes).' });
  }

  const first = data && data.total > 0 ? (query.all ? 1 : (data.page - 1) * data.size + 1) : 0;
  const last = data ? (query.all ? rows.length : Math.min(data.page * data.size, data.total)) : 0;

  return (
    <s-page inlineSize="large" heading={`Clearance Items : ${heading}`}>
      <s-button slot="secondary-actions" href="/dashboard">Dashboard</s-button>
      <s-button slot="primary-action" loading={(loading && busy === 'refresh') || undefined} onClick={async () => { setBusy('refresh'); try { await load(); } finally { setBusy(null); } }}>Refresh</s-button>
      {error && <s-banner tone="critical" heading="Could not load the list">{error}</s-banner>}
      {data?.capped && <s-banner tone="warning">Only the first 5,000 items are shown. Pick a brand or a status.</s-banner>}
      {notice && (
        <s-banner tone={notice.tone} dismissible onDismiss={() => setNotice(null)}>
          {notice.text}
          {link && notice.tone === 'success' && <s-link href={link.url} target="_blank">Download the file</s-link>}
        </s-banner>
      )}

      <s-section>
        <s-stack direction="block" gap="base">
          <s-text color="subdued">Every ordered item whose name contains "Clearance". Without a status chosen, Completed, Cancelled, Deleted, Order Failed and Awaiting Payment items are left out.</s-text>
          <s-stack direction="inline" gap="base" alignItems="end">
            <s-select label="Brand" value={query.brand} onChange={(e) => { const brand = e.currentTarget.value; change({ brand }); }}>
              <s-option value="">All Brands</s-option>
              <s-option value={STORE}>Store Orders</s-option>
              {(data?.brands ?? []).map((b) => <s-option key={b} value={b}>{b}</s-option>)}
            </s-select>
            <s-select label="Order Status" value={query.status} onChange={(e) => { const status = e.currentTarget.value; change({ status }); }}>
              <s-option value="">Open items</s-option>
              <s-option value="all">Every status</s-option>
              {byLabel.map((s) => <s-option key={s.id} value={String(s.id)}>{s.label}</s-option>)}
            </s-select>
            <s-search-field label="Order No." value={draftQ} onInput={(e) => setDraftQ(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === 'Enter') change({ q: draftQ }); }} />
            <LegacyButton tone="navy" onClick={() => change({ q: draftQ })}>Search</LegacyButton>
            <LegacyButton tone="navy" onClick={() => { setDraftQ(''); change({ brand: '', status: '', q: '' }); }}>Reset</LegacyButton>
          </s-stack>
          <s-stack direction="inline" gap="base" alignItems="center" justifyContent="space-between">
            <s-text>{data ? (data.total ? `Showing ${first} - ${last} Records Of ${data.total}` : '0 Records') : 'Loading...'}</s-text>
            {data && data.pageCount > 1 && <Pager page={data.page} pageCount={data.pageCount} all={query.all} onPage={(p) => setQuery((q) => ({ ...q, page: p, all: false }))} onAll={() => setQuery((q) => ({ ...q, all: true }))} />}
            <LegacyButton tone="navy" loading={busy === 'csv' || undefined} onClick={csv}>Export CSV</LegacyButton>
          </s-stack>
        </s-stack>
      </s-section>

      <s-section padding="none">
        {data && rows.length === 0 ? (
          <EmptyState title="No clearance items" hint="No ordered clearance item matches. Change the filters or press Reset." />
        ) : (
          <s-table>
            <s-table-header-row>
              <s-table-header listSlot="primary">Order No</s-table-header>
              <s-table-header>Brand</s-table-header>
              <s-table-header>Product</s-table-header>
              <s-table-header>Code</s-table-header>
              <s-table-header>Exp. Del.</s-table-header>
              <s-table-header format="numeric">Qty.</s-table-header>
              <s-table-header>Date</s-table-header>
              <s-table-header>Status</s-table-header>
            </s-table-header-row>
            <s-table-body>
              {rows.map((r) => (
                <s-table-row key={r.lineId}>
                  <s-table-cell><><s-link href={orderUrl(r.orderId)}>{r.orderName}</s-link><OrderTab gid={r.orderId} /></></s-table-cell>
                  <s-table-cell>{r.store ? <s-badge>Store</s-badge> : null}{r.brand ?? ''}</s-table-cell>
                  <s-table-cell>
                    <s-stack direction="block" gap="small-500">
                      <s-text>{r.product}</s-text>
                      {r.options && <s-text color="subdued">{r.options}</s-text>}
                    </s-stack>
                  </s-table-cell>
                  <s-table-cell>{r.sku ?? ''}</s-table-cell>
                  <s-table-cell>{dmy(r.expectedDate)}</s-table-cell>
                  <s-table-cell>{r.quantity}</s-table-cell>
                  <s-table-cell>{formatDate(r.orderDate)}</s-table-cell>
                  <s-table-cell>{r.statusId ? <s-badge tone={statusTone(r.statusId)}>{labelFor(r.statusId)}</s-badge> : <s-text color="subdued">Not set</s-text>}</s-table-cell>
                </s-table-row>
              ))}
            </s-table-body>
          </s-table>
        )}
      </s-section>
    </s-page>
  );
}
