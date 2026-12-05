import LegacyButton from './LegacyButton.jsx';
import { useCallback, useEffect, useRef, useState } from 'react';
import OrderTab from './OrderTab.jsx';
import EmptyState from './EmptyState.jsx';
import Pager from './Pager.jsx';
import { loadDamage, removeDamage } from './damageItems';

const orderUrl = (gid) => `/orders/${gid.split('/').pop()}`;
const when = (iso) => new Date(iso).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' });

// Damage Item(s) (old Stock menu): every damage photo added on an order page, with a brand filter and delete.
export default function DamageItemsPage() {
  const [query, setQuery] = useState({ brand: '', q: '', page: 1, all: false });
  const [draftQ, setDraftQ] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(null); // 'refresh' | 'delete'
  const [picked, setPicked] = useState(() => new Set());
  const [confirming, setConfirming] = useState(false);

  const latest = useRef(0);
  const load = useCallback(async () => {
    const mine = ++latest.current;
    setLoading(true);
    const res = await loadDamage(query);
    if (mine !== latest.current) return;
    setLoading(false);
    if (res.ok) { setData(res.data); setError(null); } else setError(res.message);
  }, [query]);
  useEffect(() => { load(); }, [load]);

  const rows = data?.rows ?? [];
  const change = (next) => { setPicked(new Set()); setConfirming(false); setQuery((q) => ({ ...q, page: 1, all: false, ...next })); };
  const allPicked = rows.length > 0 && rows.every((r) => picked.has(r.id));
  const tick = (id, on) => setPicked((s) => { const n = new Set(s); if (on) n.add(id); else n.delete(id); return n; });

  async function remove() {
    setBusy('delete');
    const res = await removeDamage([...picked]);
    setBusy(null);
    setConfirming(false);
    if (!res.ok) { setNotice({ tone: 'critical', text: res.message }); return; }
    setNotice({ tone: 'success', text: `${res.data} damage record(s) and their photos deleted.` });
    setPicked(new Set());
    load();
  }

  const first = data && data.total > 0 ? (query.all ? 1 : (data.page - 1) * data.size + 1) : 0;
  const last = data ? (query.all ? rows.length : Math.min(data.page * data.size, data.total)) : 0;

  return (
    <s-page inlineSize="large" heading="Damage Item(s)">
      <s-button slot="secondary-actions" href="/dashboard">Dashboard</s-button>
      <s-button slot="primary-action" loading={(loading && busy === 'refresh') || undefined} onClick={async () => { setBusy('refresh'); try { await load(); } finally { setBusy(null); } }}>Refresh</s-button>
      {error && <s-banner tone="critical" heading="Could not load the list">{error}</s-banner>}
      {notice && <s-banner tone={notice.tone} dismissible onDismiss={() => setNotice(null)}>{notice.text}</s-banner>}

      <s-section>
        <s-stack direction="block" gap="base">
          <s-text color="subdued">Damage photos added in the Damage Items box on an order page. Click a photo to open it full size.</s-text>
          <s-stack direction="inline" gap="base" alignItems="end">
            <s-select label="Brand" value={query.brand} onChange={(e) => { const brand = e.currentTarget.value; change({ brand }); }}>
              <s-option value="">All Brands</s-option>
              {(data?.brands ?? []).map((b) => <s-option key={b} value={b}>{b}</s-option>)}
            </s-select>
            <s-search-field label="Search" placeholder="Order no, item, code or reason" value={draftQ} onInput={(e) => setDraftQ(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === 'Enter') change({ q: draftQ }); }} />
            <LegacyButton tone="navy" onClick={() => change({ q: draftQ })}>Search</LegacyButton>
            <LegacyButton tone="navy" onClick={() => { setDraftQ(''); change({ brand: '', q: '' }); }}>Reset</LegacyButton>
          </s-stack>
          <s-stack direction="inline" gap="base" alignItems="center" justifyContent="space-between">
            <s-text>{data ? (data.total ? `Showing ${first} - ${last} Records Of ${data.total}` : '0 Records') : 'Loading...'}</s-text>
            {data && data.pageCount > 1 && <Pager page={data.page} pageCount={data.pageCount} all={query.all} onPage={(p) => { setPicked(new Set()); setQuery((q) => ({ ...q, page: p, all: false })); }} onAll={() => setQuery((q) => ({ ...q, all: true }))} />}
            {confirming ? (
              <s-stack direction="inline" gap="small" alignItems="center">
                <s-text>{`Delete ${picked.size} record(s) and their photos? This cannot be undone.`}</s-text>
                <LegacyButton tone="red" loading={busy === 'delete' || undefined} onClick={remove}>Yes, delete</LegacyButton>
                <LegacyButton tone="navy" onClick={() => setConfirming(false)}>Cancel</LegacyButton>
              </s-stack>
            ) : (
              <LegacyButton tone="red" disabled={picked.size === 0 || undefined} onClick={() => setConfirming(true)}>{`Delete${picked.size ? ` (${picked.size})` : ''}`}</LegacyButton>
            )}
          </s-stack>
        </s-stack>
      </s-section>

      <s-section padding="none">
        {data && rows.length === 0 ? (
          <EmptyState title="No damage items" hint="Damage photos are added in the Damage Items box on an order page." />
        ) : (
          <s-table>
            <s-table-header-row>
              <s-table-header><s-checkbox label="Select all" labelAccessibilityVisibility="exclusive" checked={allPicked} onChange={(e) => setPicked(e.currentTarget.checked ? new Set(rows.map((r) => r.id)) : new Set())} /></s-table-header>
              <s-table-header>Id</s-table-header>
              <s-table-header listSlot="primary">Order No</s-table-header>
              <s-table-header>Brand</s-table-header>
              <s-table-header>Item</s-table-header>
              <s-table-header format="numeric">Qty</s-table-header>
              <s-table-header>Reason</s-table-header>
              <s-table-header>Photo</s-table-header>
              <s-table-header>Date / Added By</s-table-header>
            </s-table-header-row>
            <s-table-body>
              {rows.map((r) => (
                <s-table-row key={r.id}>
                  <s-table-cell><s-checkbox label={`Select ${r.id}`} labelAccessibilityVisibility="exclusive" checked={picked.has(r.id)} onChange={(e) => tick(r.id, e.currentTarget.checked)} /></s-table-cell>
                  <s-table-cell>{r.id}</s-table-cell>
                  <s-table-cell><><s-link href={orderUrl(r.orderId)}>{r.orderName}</s-link><OrderTab gid={r.orderId} /></></s-table-cell>
                  <s-table-cell>{r.brand ?? ''}</s-table-cell>
                  <s-table-cell>
                    <s-stack direction="block" gap="small-500">
                      <s-text>{r.title}</s-text>
                      {r.sku && <s-text color="subdued">{r.sku}</s-text>}
                    </s-stack>
                  </s-table-cell>
                  <s-table-cell>{r.qty}</s-table-cell>
                  <s-table-cell>{r.reason ?? ''}</s-table-cell>
                  <s-table-cell>{r.url ? <s-link href={r.url} target="_blank"><s-thumbnail src={r.url} alt={`Damage photo ${r.id}`} size="small" /></s-link> : <s-text color="subdued">Processing…</s-text>}</s-table-cell>
                  <s-table-cell>
                    <s-stack direction="block" gap="small-500">
                      <s-text>{when(r.createdAt)}</s-text>
                      <s-text color="subdued">{r.addedBy}</s-text>
                    </s-stack>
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
