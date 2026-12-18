import { useCallback, useEffect, useState } from 'react';
import { PageBar, usePaged } from './usePaged.jsx';
import EmptyState from './EmptyState.jsx';
import LegacyButton from './LegacyButton.jsx';
import { formatMoney } from './orderList';
import { ukToday } from './orderReports';
import { SHORTCUTS, shortcutRange } from './supplierSales';
import { dmy, loadOutstanding, outstandingCsv } from './supplierOutstanding';

const money = (m) => formatMoney(m, 'GBP');
const yesterday = () => new Date(Date.now() - 86400000).toLocaleDateString('en-CA', { timeZone: 'Europe/London' });

// Supplier Outstanding Summary (old Downloads menu, suppliersOutstandingPanel.php): what is still owed to suppliers for the orders placed in the dates chosen.
export default function SupplierOutstandingPage() {
  const y = yesterday();
  const today = ukToday();
  const [draft, setDraft] = useState({ from: y, to: y, view: 'data' });
  const [applied, setApplied] = useState({ from: y, to: y, view: 'data', status: null, brand: '' });
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await loadOutstanding(applied);
    setBusy(false);
    if (res.ok) { setData(res.data); setError(null); } else setError(res.message);
  }, [applied]);
  useEffect(() => { setBusy(true); load(); }, [load]);

  const pg = usePaged(data?.rows ?? []);
  const go = () => {
    if (!draft.from || !draft.to) { setNotice('Choose the From and To dates.'); return; }
    if (draft.to < draft.from) { setNotice('To Date must be >= From Date'); return; }
    setNotice(null);
    setApplied({ ...draft, status: null, brand: '' });
  };
  const drill = (extra) => setApplied({ ...applied, view: 'data', status: null, brand: '', ...extra });
  const download = () => {
    const url = URL.createObjectURL(new Blob([outstandingCsv(data)], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `Supplier_Outstanding_${data.view}_${data.from}_to_${data.to}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };

  return (
    <s-page inlineSize="large" heading="Supplier Outstanding Summary">
      <s-button slot="secondary-actions" href="/dashboard">Dashboard</s-button>
      {error && <s-banner tone="critical" heading="Could not load the report">{error}</s-banner>}
      {notice && <s-banner tone="warning" dismissible onDismiss={() => setNotice(null)}>{notice}</s-banner>}
      {data?.costLookup === 'unavailable' && <s-banner tone="warning">Shopify costs could not be read just now, so lines show no cost and are left out of the totals. Refresh in a moment.</s-banner>}
      {data?.capped && <s-banner tone="warning">Only the newest 5,000 lines in these dates are counted. Choose fewer dates.</s-banner>}
      <s-section>
        <s-stack gap="base">
          <s-stack direction="inline" gap="base" alignItems="end">
            <s-date-field label="Order date from" value={draft.from} onChange={(e) => setDraft({ ...draft, from: e.currentTarget.value })} />
            <s-date-field label="To" value={draft.to} onChange={(e) => setDraft({ ...draft, to: e.currentTarget.value })} />
            <s-select label="Report" value={draft.view} onChange={(e) => setDraft({ ...draft, view: e.currentTarget.value })}>
              <s-option value="data">Data</s-option><s-option value="reports">Reports (by status and brand)</s-option>
            </s-select>
            <LegacyButton tone="navy" onClick={go} loading={busy || undefined}>Go</LegacyButton>
          </s-stack>
          <s-stack direction="inline" gap="small-200">
            {SHORTCUTS.map(([label, preset]) => <LegacyButton tone="grey" key={label} onClick={() => setDraft({ ...draft, ...shortcutRange(preset, today) })}>{label}</LegacyButton>)}
          </s-stack>
          <s-text color="subdued">Lines of orders placed in these dates that are in an owing status, whose supplier invoice is not marked paid. Pro-forma brands leave out Stocked, Completed and Delivered. Urban Deco (CFSUD) codes and lines with no cost are left out.</s-text>
        </s-stack>
      </s-section>

      {data && (
        <s-section heading={`${data.view === 'data' ? 'Data' : 'Reports'} · ${dmy(data.from)} — ${dmy(data.to)}`}>
          <s-stack gap="base">
            <s-stack direction="inline" gap="base" alignItems="end">
              <LegacyButton tone="navy" onClick={download}>Export To CSV</LegacyButton>
              {(applied.status || applied.brand) && <LegacyButton tone="grey" onClick={() => setApplied({ ...applied, status: null, brand: '' })}>Show all</LegacyButton>}
              <s-text><s-text type="strong">{money(data.totalMinor)}</s-text> across {data.count} lines</s-text>
            </s-stack>

            {data.view === 'data' && (data.rows.length === 0 ? <EmptyState title="Nothing outstanding." hint="Try other dates." /> : (
              <s-stack gap="base"><PageBar pg={pg} />
              <s-table>
                <s-table-header-row>
                  {['Order Date', 'Order No', 'Brand', 'Type', 'Product', 'Qty', 'Total Cost', 'Item Status', 'Expected Date', 'Delivery Date'].map((h, i) => <s-table-header key={h} listSlot={i === 1 ? 'primary' : undefined}>{h}</s-table-header>)}
                </s-table-header-row>
                <s-table-body>
                  {pg.items.map((r) => (
                    <s-table-row key={r.lineId}>
                      <s-table-cell>{dmy(r.orderDate)}</s-table-cell>
                      <s-table-cell><s-link href={`/orders/${r.orderId.split('/').pop()}`}>{r.orderName}</s-link></s-table-cell>
                      <s-table-cell>{r.brand}</s-table-cell>
                      <s-table-cell>{r.terms}</s-table-cell>
                      <s-table-cell>{r.title}{r.variantTitle ? ` - ${r.variantTitle}` : ''}</s-table-cell>
                      <s-table-cell>{String(r.quantity)}</s-table-cell>
                      <s-table-cell>{money(r.finalMinor ?? 0)}</s-table-cell>
                      <s-table-cell>{r.status}</s-table-cell>
                      <s-table-cell>{dmy(r.expectedDate) || '---'}</s-table-cell>
                      <s-table-cell>{dmy(r.deliveryDate) || '---'}</s-table-cell>
                    </s-table-row>
                  ))}
                </s-table-body>
              </s-table></s-stack>
            ))}

            {data.view === 'reports' && (
              <s-stack gap="large">
                <s-stack gap="small-200">
                  <s-heading>Status Wise Report</s-heading>
                  {data.byStatus.length === 0 ? <s-text>Nothing outstanding.</s-text> : (
                    <s-table>
                      <s-table-header-row><s-table-header listSlot="primary">Status</s-table-header><s-table-header format="numeric">Amount</s-table-header></s-table-header-row>
                      <s-table-body>{data.byStatus.map((s) => (
                        <s-table-row key={s.statusId}><s-table-cell><LegacyButton tone="grey" onClick={() => drill({ status: s.statusId })}>{s.status}</LegacyButton></s-table-cell><s-table-cell>{money(s.amountMinor)}</s-table-cell></s-table-row>
                      ))}</s-table-body>
                    </s-table>
                  )}
                </s-stack>
                <s-stack gap="small-200">
                  <s-heading>Brand Wise Report</s-heading>
                  {data.byBrand.length === 0 ? <s-text>Nothing outstanding.</s-text> : (
                    <s-table>
                      <s-table-header-row><s-table-header listSlot="primary">Brand</s-table-header><s-table-header format="numeric">Amount</s-table-header></s-table-header-row>
                      <s-table-body>{data.byBrand.map((b) => (
                        <s-table-row key={b.brand}><s-table-cell><LegacyButton tone="grey" onClick={() => drill({ brand: b.brand })}>{b.brand}</LegacyButton></s-table-cell><s-table-cell>{money(b.amountMinor)}</s-table-cell></s-table-row>
                      ))}</s-table-body>
                    </s-table>
                  )}
                </s-stack>
              </s-stack>
            )}
          </s-stack>
        </s-section>
      )}
    </s-page>
  );
}
