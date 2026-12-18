import LegacyButton from './LegacyButton.jsx';
import { useCallback, useEffect, useState } from 'react';
import OrderTab from './OrderTab.jsx';
import ProformaUpload from './ProformaUpload.jsx';
import { labelFor } from '../../extensions/cfs-order-status/src/statuses';
import { archiveOrders, loadBrands, loadOrderList } from './listApi';
import { runBackfill } from './mirrorSync';
import ExpandedOrder from './ExpandedOrder.jsx';
import Pager from './Pager.jsx';
import { LegacyBarCss } from './LegacyBar.jsx';
import EmptyState from './EmptyState.jsx';
import ProcessOrderButton from './ProcessOrderButton.jsx';
import { formatDate, formatMoney, gatewayLabel, payTypeLabel, rangeText, statusTone } from './orderList';
import { toneStyle } from './toneStyle';
import SiteMark from './SiteMark.jsx';
import { useSiteLogos } from './siteLogos';
import { orderLabel } from './orderLabel';
import { orderPath } from './orderLink';

const orderUrl = (gid) => `/orders/${gid.split('/').pop()}`;
const TONE = { red: 'critical', blue: 'info' };
const PAY_TONE = { paid: 'success', partial: 'warning', awaiting: 'neutral', failed: 'critical' };

// By Order: one row per order, 50 per page. Filters run on the backend, so they cover every order, not only the ones loaded.
export default function OrdersByOrder() {
  const logos = useSiteLogos();
  const [applied, setApplied] = useState({ page: 1, all: false, brand: '', from: '', to: '', q: '', archived: false });
  const [draft, setDraft] = useState({ brand: '', from: '', to: '', q: '' });
  const [brands, setBrands] = useState([]);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshClicked, setRefreshClicked] = useState(false); // so only Refresh spins when it is pressed, not on other reloads
  const [error, setError] = useState(null);
  const [picked, setPicked] = useState(() => new Set());
  const [confirming, setConfirming] = useState(false);
  const [notice, setNotice] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [open, setOpen] = useState([]); // orders whose lines are expanded, newest first

  useEffect(() => { loadBrands().then((r) => r.ok && setBrands(r.brands)); }, []);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await loadOrderList(applied);
    if (res.ok) { setData(res.data); setError(null); } else setError(res.message);
    setPicked(new Set());
    setConfirming(false);
    setLoading(false);
  }, [applied]);

  useEffect(() => { load(); }, [load]);

  const go = (extra = {}) => setApplied((a) => ({ ...a, ...draft, page: 1, all: false, ...extra }));
  const goPage = (page) => setApplied((a) => ({ ...a, page, all: false }));
  const rows = data?.rows ?? [];
  const mine = rows.filter((r) => !r.viewOnly); // only this store's orders can be ticked
  const allPicked = mine.length > 0 && mine.every((r) => picked.has(r.orderId));

  const toggle = (id) => setPicked((p) => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const toggleOpen = (r) => setOpen((o) => (o.some((x) => x.orderId === r.orderId) ? o.filter((x) => x.orderId !== r.orderId) : [{ orderId: r.orderId, name: r.name }, ...o]));
  const toggleAll = () => setPicked(allPicked ? new Set() : new Set(mine.map((r) => r.orderId)));

  // Copies every order from Shopify into the lists' data. Needed once after an update adds new fields; safe to repeat.
  async function refreshOrderData() {
    setRefreshing(true);
    const res = await runBackfill((n) => setNotice({ tone: 'info', text: `Refreshing order data: ${n} orders copied so far...` }));
    setRefreshing(false);
    setNotice(res.ok ? { tone: 'success', text: `Order data refreshed: ${res.count} orders copied.` } : { tone: 'critical', text: `Refresh stopped after ${res.count} orders: ${res.message}` });
    await load();
  }

  async function confirmArchive() {
    const restoring = applied.archived;
    const res = await archiveOrders([...picked], !restoring);
    if (res.ok) setNotice({ tone: 'success', text: `${res.count} order${res.count === 1 ? '' : 's'} ${restoring ? 'restored' : 'archived'}.` });
    else setNotice({ tone: 'critical', text: res.message });
    await load();
  }

  return (
    <s-page heading="Orders" inlineSize="large">
      <s-button slot="secondary-actions" href="/dashboard">Dashboard</s-button>
      <s-button slot="secondary-actions" href="/orders-by-brand">Orders by Brand</s-button>
      <s-button slot="secondary-actions" href="/refunds">Refund Orders List</s-button>
      <s-button slot="secondary-actions" href="/reports">Reports</s-button>
      <s-button slot="secondary-actions" href="/email-templates">Email templates</s-button>
      <s-button slot="secondary-actions" onClick={refreshOrderData} loading={refreshing || undefined}>Refresh order data</s-button>
      <s-button slot="primary-action" onClick={async () => { setRefreshClicked(true); try { await load(); } finally { setRefreshClicked(false); } }} loading={(loading && refreshClicked) || undefined}>Refresh</s-button>

      {error && <s-banner tone="critical" heading="Could not load orders">{error}</s-banner>}
      {notice && <s-banner tone={notice.tone} dismissible onDismiss={() => setNotice(null)}>{notice.text}</s-banner>}
      {data?.capped && <s-banner tone="warning">Showing the newest 2,000 of {data.total} orders. Narrow the filters to see the rest.</s-banner>}

      <LegacyBarCss />
      <div className="cfs-barwrap">
        <div className="cfs-bar">
          <label className="cfs-lab">Filter</label>
          <select aria-label="Filter by brand" value={draft.brand} onChange={(e) => setDraft({ ...draft, brand: e.target.value })}>
            <option value="">--- Filter By Brand ---</option>
            {brands.map((b) => <option key={b} value={b}>{b}</option>)}
          </select>
          <label className="cfs-lab">Date</label>
          <input type="date" aria-label="Date from" value={draft.from} onChange={(e) => setDraft({ ...draft, from: e.target.value })} />
          <input type="date" aria-label="Date to" value={draft.to} onChange={(e) => setDraft({ ...draft, to: e.target.value })} />
          <LegacyButton tone="navy" onClick={() => go()}>GO</LegacyButton>
          <label className="cfs-chk"><input type="checkbox" checked={applied.archived} onChange={(e) => go({ archived: e.target.checked })} /> Archived orders</label>
        </div>
        <div className="cfs-bar">
          <span className="cfs-count">{data ? rangeText(data.page, 50, data.total, applied.all) : 'Loading...'}</span>
          <span className="cfs-pill">{picked.size} order{picked.size === 1 ? '' : 's'} selected</span>
          {data && <Pager page={data.page} pageCount={data.pageCount} all={applied.all} onPage={goPage} onAll={() => setApplied((a) => ({ ...a, all: true, page: 1 }))} />}
          <span className="cfs-grow" />
          <ProcessOrderButton orderIds={[...picked]} disabled={picked.size === 0 || applied.archived} onDone={load} />
          <ProformaUpload orderIds={[...picked]} disabled={picked.size === 0 || applied.archived} onDone={load} />
          <LegacyButton tone="red" disabled={picked.size === 0 || undefined} onClick={() => setConfirming(true)}>
            {applied.archived ? 'Restore' : 'Archive'} selected ({picked.size})
          </LegacyButton>
          <input type="search" placeholder="Order no, name, email, phone or postcode" aria-label="Search" value={draft.q}
            onChange={(e) => setDraft({ ...draft, q: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') go({ q: draft.q }); }} />
          <LegacyButton tone="navy" onClick={() => go({ q: draft.q })}>Search</LegacyButton>
        </div>
      </div>
      {confirming && (
        <s-section>
          <s-banner tone="warning" heading={`${applied.archived ? 'Restore' : 'Archive'} ${picked.size} order${picked.size === 1 ? '' : 's'}?`}>
            {applied.archived ? 'They will appear in the lists again.' : 'They are hidden from these lists, and nothing changes in Shopify. You can restore them from Archived orders.'}
            <s-button slot="primary-action" onClick={confirmArchive}>{applied.archived ? 'Restore' : 'Archive'}</s-button>
            <s-button slot="secondary-actions" onClick={() => setConfirming(false)}>Cancel</s-button>
          </s-banner>
        </s-section>
      )}

      {open.map((o) => <ExpandedOrder key={o.orderId} orderId={o.orderId} name={o.name} onClose={() => setOpen((list) => list.filter((x) => x.orderId !== o.orderId))} />)}

      <s-section padding="none">
        <s-table>
          <s-table-header-row>
            <s-table-header><s-checkbox label="Select all" labelAccessibilityVisibility="exclusive" checked={allPicked} onChange={toggleAll} /></s-table-header>
            <s-table-header listSlot="primary">Date</s-table-header>
            <s-table-header>Site</s-table-header>
            <s-table-header>Order No</s-table-header>
            <s-table-header>Customer</s-table-header>
            <s-table-header>Pay Mode</s-table-header>
            <s-table-header format="numeric">Total</s-table-header>
            <s-table-header>Pay Type</s-table-header>
            <s-table-header>Status</s-table-header>
            <s-table-header>Lines</s-table-header>
          </s-table-header-row>
          <s-table-body>
            {rows.map((r) => {
              const tone = TONE[r.tone];
              const statuses = r.lineStatuses.filter((id) => id != null);
              return (
                <s-table-row key={r.orderId}>
                  <s-table-cell>{r.viewOnly ? null : <s-checkbox label={`Select ${r.name}`} labelAccessibilityVisibility="exclusive" checked={picked.has(r.orderId)} onChange={() => toggle(r.orderId)} />}</s-table-cell>
                  <s-table-cell>
                    <s-stack direction="block">
                      <s-text tone={tone}><span style={toneStyle(tone)}>{formatDate(r.createdAt)}</span></s-text>
                      <s-text color="subdued">{r.name}</s-text>
                    </s-stack>
                  </s-table-cell>
                  <s-table-cell><SiteMark code={r.site} logos={logos} /></s-table-cell>
                  <s-table-cell>{r.viewOnly ? <><s-link href={orderPath(r.orderId, r.shop)}><s-text tone={tone}><span style={toneStyle(tone)}>{orderLabel(r.site, r.name)}</span></s-text></s-link><OrderTab gid={r.orderId} /></> : <><s-link href={orderUrl(r.orderId)}><s-text tone={tone}><span style={toneStyle(tone)}>{orderLabel(r.site, r.name)}</span></s-text></s-link><OrderTab gid={r.orderId} /></>}</s-table-cell>
                  <s-table-cell>
                    <s-text tone={tone}><span style={toneStyle(tone)}>{r.customerName ?? r.email ?? 'Guest'}</span></s-text>
                    {r.repeatCustomer && <s-text> ★</s-text>}
                  </s-table-cell>
                  <s-table-cell>
                    <s-stack direction="inline" gap="small-200" alignItems="center">
                      <s-badge>{gatewayLabel(r.gateway)}</s-badge>
                      {r.orderTakenBy && <s-badge tone="critical">By : {r.orderTakenBy.toUpperCase()}</s-badge>}
                      {r.orderSource && r.orderSource !== 'Website' && <s-badge tone="success">{r.orderSource}</s-badge>}
                    </s-stack>
                  </s-table-cell>
                  <s-table-cell><s-text tone={tone}><span style={toneStyle(tone)}>{formatMoney(r.totalMinor, r.currency)}</span></s-text></s-table-cell>
                  <s-table-cell><s-badge tone={PAY_TONE[r.payType]}>{payTypeLabel(r.payType)}</s-badge></s-table-cell>
                  <s-table-cell>
                    <s-stack direction="block" gap="small-200">
                      {statuses.length === 0 && <s-text>Not set</s-text>}
                      {statuses.map((id, i) => <s-badge key={`${id}-${i}`} tone={statusTone(id)}>{labelFor(id)}</s-badge>)}
                    </s-stack>
                  </s-table-cell>
                  <s-table-cell>
                    {r.viewOnly ? null : <LegacyButton tone="grey" onClick={() => toggleOpen(r)}>{open.some((x) => x.orderId === r.orderId) ? 'Hide' : 'Lines'}</LegacyButton>}
                  </s-table-cell>
                </s-table-row>
              );
            })}
          </s-table-body>
        </s-table>
        {!loading && rows.length === 0 && !error && <EmptyState title="No orders match" hint="Change the filters and press GO, or clear the search." />}
      </s-section>
      {loading && !data && <s-spinner accessibilityLabel="Loading orders" />}
    </s-page>
  );
}
