import LegacyButton from './LegacyButton.jsx';
import { useCallback, useEffect, useRef, useState } from 'react';
import OrderTab from './OrderTab.jsx';
import { labelFor } from '../../extensions/cfs-order-status/src/statuses';
import EmptyState from './EmptyState.jsx';
import Pager from './Pager.jsx';
import { statusTone } from './orderList';
import { creditsLink, loadCredits, markReceived, markUsed, saveAmount } from './creditNotes';

const orderUrl = (gid) => `/orders/${gid.split('/').pop()}`;
const gbp = (minor) => (minor === null || minor === undefined ? '' : `£${(minor / 100).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
const plain = (minor) => (minor / 100).toFixed(2);

// Credit Note (old Stock menu): items a supplier owes a credit note for. Change the amount, mark received, mark used.
export default function CreditNotesPage() {
  const [query, setQuery] = useState({ brand: '', status: '', q: '', page: 1, all: false });
  const [draftQ, setDraftQ] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [link, setLink] = useState(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(null); // 'refresh' | 'csv' | 'received' | 'amount:<id>' | 'used:<id>'
  const [picked, setPicked] = useState(() => new Set());

  const latest = useRef(0);
  const load = useCallback(async () => {
    const mine = ++latest.current;
    setLoading(true);
    const res = await loadCredits(query);
    if (mine !== latest.current) return;
    setLoading(false);
    if (res.ok) { setData(res.data); setError(null); } else setError(res.message);
  }, [query]);
  useEffect(() => { load(); }, [load]);

  const rows = data?.rows ?? [];
  const change = (next) => { setLink(null); setPicked(new Set()); setQuery((q) => ({ ...q, page: 1, all: false, ...next })); };
  const toggle = (id) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const allPicked = rows.length > 0 && rows.every((r) => picked.has(r.id));

  async function run(key, call, success) {
    setBusy(key);
    const res = await call();
    setBusy(null);
    if (!res.ok) { setNotice({ tone: 'critical', text: res.message }); return false; }
    if (success) setNotice({ tone: 'success', text: success(res.data) });
    await load();
    return true;
  }

  async function amount(row, value) {
    if (value.trim() === plain(row.amountMinor)) return;
    await run(`amount:${row.id}`, () => saveAmount(row.id, value), () => `Credit amount for ${row.orderName} saved.`);
  }

  async function received() {
    const ids = [...picked];
    if (await run('received', () => markReceived(ids), (d) => `${d.count ?? 0} credit note(s) marked received.`)) setPicked(new Set());
  }

  async function csv() {
    setBusy('csv');
    const res = await creditsLink(query);
    setBusy(null);
    if (!res.ok) { setLink(null); setNotice({ tone: 'critical', text: res.message }); return; }
    setLink(res.data);
    setNotice({ tone: 'success', text: 'Your file is ready (the link works for 5 minutes).' });
  }

  const first = data && data.total > 0 ? (query.all ? 1 : (data.page - 1) * data.size + 1) : 0;
  const last = data ? (query.all ? rows.length : Math.min(data.page * data.size, data.total)) : 0;

  return (
    <s-page heading="Credit Note">
      <s-button slot="secondary-actions" href="/dashboard">Dashboard</s-button>
      <s-button slot="primary-action" loading={(loading && busy === 'refresh') || undefined} onClick={async () => { setBusy('refresh'); try { await load(); } finally { setBusy(null); } }}>Refresh</s-button>
      {error && <s-banner tone="critical" heading="Could not load the list">{error}</s-banner>}
      {data?.costLookup === 'unavailable' && <s-banner tone="warning">Shopify could not be reached, so Unit Cost is blank. Press Refresh to try again.</s-banner>}
      {notice && (
        <s-banner tone={notice.tone} dismissible onDismiss={() => setNotice(null)}>
          {notice.text}
          {link && notice.tone === 'success' && <s-link href={link.url} target="_blank">Download the file</s-link>}
        </s-banner>
      )}

      <s-section>
        <s-stack direction="block" gap="base">
          <s-text color="subdued">Items a supplier owes a credit note for. An item appears here when it is set to Awaiting Credit Note with a credit note amount. Type a new amount and leave the box to save it.</s-text>
          <s-box padding="base" background="subdued" borderRadius="base">
            <s-stack direction="block" gap="small-300">
              <s-text color="subdued">Total pending credit (not received, not used)</s-text>
              <s-heading>{data ? gbp(data.pendingMinor) : '…'}</s-heading>
            </s-stack>
          </s-box>
          <s-stack direction="inline" gap="base" alignItems="end">
            <s-select label="Brand" value={query.brand} onChange={(e) => { const brand = e.currentTarget.value; change({ brand }); }}>
              <s-option value="">All Brands</s-option>
              {(data?.brands ?? []).map((b) => <s-option key={b.brand} value={b.brand}>{`${b.brand} (${b.count})`}</s-option>)}
            </s-select>
            <s-select label="Order Status" value={query.status} onChange={(e) => { const status = e.currentTarget.value; change({ status }); }}>
              <s-option value="">All Statuses</s-option>
              {(data?.statuses ?? []).map((s) => <s-option key={s.statusId} value={String(s.statusId)}>{`${s.label} (${s.count})`}</s-option>)}
            </s-select>
            <s-search-field label="Search" placeholder="Order no, item, code or brand" value={draftQ} onInput={(e) => setDraftQ(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === 'Enter') change({ q: draftQ }); }} />
            <LegacyButton tone="navy" onClick={() => change({ q: draftQ })}>Search</LegacyButton>
            <LegacyButton tone="navy" onClick={() => { setDraftQ(''); change({ brand: '', status: '', q: '' }); }}>Reset</LegacyButton>
          </s-stack>
          <s-stack direction="inline" gap="base" alignItems="center" justifyContent="space-between">
            <s-text>{data ? (data.total ? `Showing ${first} - ${last} Records Of ${data.total}` : '0 Records') : 'Loading...'}</s-text>
            {data && data.pageCount > 1 && <Pager page={data.page} pageCount={data.pageCount} all={query.all} onPage={(p) => { setPicked(new Set()); setQuery((q) => ({ ...q, page: p, all: false })); }} onAll={() => setQuery((q) => ({ ...q, all: true }))} />}
            <s-stack direction="inline" gap="small">
              <LegacyButton tone="navy" disabled={picked.size === 0 || undefined} loading={busy === 'received' || undefined} onClick={received}>{`Mark Credit Received${picked.size ? ` (${picked.size})` : ''}`}</LegacyButton>
              <LegacyButton tone="navy" loading={busy === 'csv' || undefined} onClick={csv}>Export CSV</LegacyButton>
            </s-stack>
          </s-stack>
        </s-stack>
      </s-section>

      <s-section padding="none">
        {data && rows.length === 0 ? (
          <EmptyState title="No credit notes" hint="No item is waiting on a supplier credit note here. Change the filters or press Reset." />
        ) : (
          <s-table>
            <s-table-header-row>
              <s-table-header><s-checkbox label="Select all" labelAccessibilityVisibility="exclusive" checked={allPicked} onChange={(e) => setPicked(e.currentTarget.checked ? new Set(rows.map((r) => r.id)) : new Set())} /></s-table-header>
              <s-table-header listSlot="primary">Order No.</s-table-header>
              <s-table-header>Item</s-table-header>
              <s-table-header>Brand</s-table-header>
              <s-table-header format="numeric">Qty.</s-table-header>
              <s-table-header format="currency">Unit Cost</s-table-header>
              <s-table-header>Credit Amount</s-table-header>
              <s-table-header>Order Status</s-table-header>
              <s-table-header>Credit Received?</s-table-header>
              <s-table-header>Last Updated</s-table-header>
              <s-table-header>Used</s-table-header>
            </s-table-header-row>
            <s-table-body>
              {rows.map((r) => (
                <s-table-row key={r.id}>
                  <s-table-cell><s-checkbox label={`Select ${r.orderName}`} labelAccessibilityVisibility="exclusive" checked={picked.has(r.id)} onChange={() => toggle(r.id)} /></s-table-cell>
                  <s-table-cell><><s-link href={orderUrl(r.orderId)}>{r.orderName}</s-link><OrderTab gid={r.orderId} /></></s-table-cell>
                  <s-table-cell>
                    {r.removed ? <s-text color="subdued">No longer on the order</s-text> : (
                      <s-stack direction="block" gap="small-500">
                        <s-text>{r.product}</s-text>
                        <s-text color="subdued">{[r.options, r.sku].filter(Boolean).join(' · ')}</s-text>
                      </s-stack>
                    )}
                  </s-table-cell>
                  <s-table-cell>{r.brand ?? ''}</s-table-cell>
                  <s-table-cell>{r.quantity ?? ''}</s-table-cell>
                  <s-table-cell>{gbp(r.unitCostMinor)}</s-table-cell>
                  <s-table-cell>
                    <s-box minInlineSize="110px">
                      <s-text-field label="Credit amount" labelAccessibilityVisibility="exclusive" prefix="£" value={plain(r.amountMinor)} disabled={busy === `amount:${r.id}` || undefined} onChange={(e) => amount(r, e.currentTarget.value)} />
                    </s-box>
                  </s-table-cell>
                  <s-table-cell>{r.statusId ? <s-badge tone={statusTone(r.statusId)}>{labelFor(r.statusId)}</s-badge> : ''}</s-table-cell>
                  <s-table-cell>
                    <s-stack direction="block" gap="small-500">
                      <s-badge tone={r.received ? 'success' : 'critical'}>{r.received ? 'Yes' : 'No'}</s-badge>
                      {r.receivedBy && <s-text color="subdued">{r.receivedBy}</s-text>}
                    </s-stack>
                  </s-table-cell>
                  <s-table-cell>{r.updatedByName ?? ''}</s-table-cell>
                  <s-table-cell>
                    <LegacyButton tone="navy" variant={r.used ? 'primary' : 'secondary'} loading={busy === `used:${r.id}` || undefined} onClick={() => run(`used:${r.id}`, () => markUsed(r.id, !r.used))}>{r.used ? '✓ Credit Used' : 'Mark Used'}</LegacyButton>
                  </s-table-cell>
                </s-table-row>
              ))}
            </s-table-body>
          </s-table>
        )}
      </s-section>
    </s-page>
  );
}
