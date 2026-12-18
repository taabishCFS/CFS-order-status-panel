import { useCallback, useEffect, useState } from 'react';
import { PageBar, usePaged } from './usePaged.jsx';
import EmptyState from './EmptyState.jsx';
import LegacyButton from './LegacyButton.jsx';
import { ukToday } from './orderReports';
import { SHORTCUTS, shortcutRange } from './supplierSales';
import { VIEW_TITLE, dmy, loadRefundReport, money, refundCsv } from './refundReport';

const yesterday = () => new Date(Date.now() - 86400000).toLocaleDateString('en-CA', { timeZone: 'Europe/London' });

// Refund Transactions (old Downloads menu, refundReport.php): Refund Data, Refund Reasons or Brand Wise for the dates chosen.
export default function RefundTransactionsPage() {
  const y = yesterday();
  const today = ukToday();
  const [draft, setDraft] = useState({ from: y, to: y, view: 'data', pay: 'all' });
  const [applied, setApplied] = useState({ from: y, to: y, view: 'data', pay: 'all', reason: '' });
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');

  const load = useCallback(async () => {
    const res = await loadRefundReport(applied);
    setBusy(false);
    if (res.ok) { setData(res.data); setError(null); } else setError(res.message);
  }, [applied]);
  useEffect(() => { load(); }, [load]);

  const go = () => {
    if (!draft.from || !draft.to) { setNotice('Choose the From and To dates.'); return; }
    if (draft.to < draft.from) { setNotice('To Date must be >= From Date'); return; }
    setNotice(null); setBusy(true);
    setApplied({ ...draft, reason: '' });
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([refundCsv(data)], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${VIEW_TITLE[data.view].replace(/ /g, '_')}_${data.from}_to_${data.to}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };
  const q = search.trim().toLowerCase();
  const rows = (data?.rows ?? []).filter((r) => !q || JSON.stringify(r).toLowerCase().includes(q));
  const pg = usePaged(rows);
  const title = data?.reason ? `${(data.reasonChoices.find((c) => c.code === data.reason)?.label ?? data.reason)} Data Report` : data ? VIEW_TITLE[data.view] : 'Refund Transactions';

  return (
    <s-page inlineSize="large" heading="Refund Transactions">
      <s-button slot="secondary-actions" href="/dashboard">Dashboard</s-button>
      {error && <s-banner tone="critical" heading="Could not load the report">{error}</s-banner>}
      {notice && <s-banner tone="warning" dismissible onDismiss={() => setNotice(null)}>{notice}</s-banner>}
      {data?.capped && <s-banner tone="warning">Only the newest 5,000 refunds in these dates are shown. Choose fewer dates.</s-banner>}
      <s-section>
        <s-stack gap="base">
          <s-stack direction="inline" gap="base" alignItems="end">
            <s-date-field label="From" value={draft.from} onChange={(e) => setDraft({ ...draft, from: e.currentTarget.value })} />
            <s-date-field label="To" value={draft.to} onChange={(e) => setDraft({ ...draft, to: e.currentTarget.value })} />
            <s-select label="Report" value={draft.view} onChange={(e) => setDraft({ ...draft, view: e.currentTarget.value })}>
              <s-option value="data">Refund Data</s-option><s-option value="reasons">Refund Reasons</s-option><s-option value="brands">Brand Wise</s-option>
            </s-select>
            {draft.view === 'data' && (
              <s-select label="Payment" value={draft.pay} onChange={(e) => setDraft({ ...draft, pay: e.currentTarget.value })}>
                <s-option value="all">All</s-option><s-option value="paid">Paid</s-option><s-option value="unpaid">Un Paid</s-option>
              </s-select>
            )}
            <LegacyButton tone="navy" onClick={go} loading={busy || undefined}>Go</LegacyButton>
          </s-stack>
          <s-stack direction="inline" gap="small-200">
            {SHORTCUTS.map(([label, preset]) => <LegacyButton tone="grey" key={label} onClick={() => setDraft({ ...draft, ...shortcutRange(preset, today) })}>{label}</LegacyButton>)}
          </s-stack>
          <s-text color="subdued">Refunds are dated by when they were refunded, or by when they were added if not refunded yet. Reasons and Brand Wise count refunded ones only.</s-text>
        </s-stack>
      </s-section>

      {data && (
        <s-section heading={`${title} · ${dmy(data.from)} — ${dmy(data.to)}`}>
          <s-stack gap="base">
            <s-stack direction="inline" gap="base" alignItems="end">
              {data.view === 'data' && <s-text-field label="Search" value={search} onInput={(e) => setSearch(e.currentTarget.value)} />}
              <LegacyButton tone="navy" onClick={download}>Export To CSV</LegacyButton>
              {data.reason && <LegacyButton tone="grey" onClick={() => setApplied({ ...applied, reason: '' })}>All reasons</LegacyButton>}
              <s-text>{data.totals.count} refunds{data.view === 'brands' ? '' : ` · ${money(data.totals.amountMinor ?? 0)} refunded`}{data.view === 'brands' ? ` · ${money(data.totals.refundMinor ?? 0)} refunded` : ''}</s-text>
            </s-stack>

            {data.view === 'data' && (rows.length === 0 ? <EmptyState title="No refunds found." hint="Try other dates." /> : (
              <s-stack gap="base"><PageBar pg={pg} />
              <s-table>
                <s-table-header-row>
                  {['Order Date', 'Order Number', 'Added On', 'Pay Mode', 'Refunded Amount', 'Payment type', 'Refund Reason', 'Refund Notes', 'Refunded ?', 'Refund Date', 'Operator', 'Order Total', 'Brand'].map((h, i) => <s-table-header key={h} listSlot={i === 1 ? 'primary' : undefined}>{h}</s-table-header>)}
                </s-table-header-row>
                <s-table-body>
                  {pg.items.map((r) => (
                    <s-table-row key={r.id}>
                      <s-table-cell>{dmy(r.orderDate)}</s-table-cell>
                      <s-table-cell><s-link href={`/orders/${r.orderId.split('/').pop()}`}>{r.orderName}</s-link></s-table-cell>
                      <s-table-cell>{dmy(r.addedOn)}</s-table-cell>
                      <s-table-cell>{r.payMode}</s-table-cell>
                      <s-table-cell>{money(r.amountMinor)}</s-table-cell>
                      <s-table-cell>{r.type}</s-table-cell>
                      <s-table-cell>{r.reasonLabel}</s-table-cell>
                      <s-table-cell>{r.notes}</s-table-cell>
                      <s-table-cell><s-badge tone={r.refunded ? 'success' : 'warning'}>{r.refunded ? 'Yes' : 'No'}</s-badge></s-table-cell>
                      <s-table-cell>{dmy(r.refundDate)}</s-table-cell>
                      <s-table-cell>{r.operator}</s-table-cell>
                      <s-table-cell>{money(r.orderTotalMinor)}</s-table-cell>
                      <s-table-cell>{r.brand}</s-table-cell>
                    </s-table-row>
                  ))}
                </s-table-body>
              </s-table></s-stack>
            ))}

            {data.view === 'reasons' && (data.reasons.length === 0 ? <EmptyState title="No refunds found." hint="Try other dates." /> : (
              <s-table>
                <s-table-header-row><s-table-header listSlot="primary">Refund Reasons</s-table-header><s-table-header format="numeric">Refund Amount</s-table-header><s-table-header format="numeric">Count</s-table-header></s-table-header-row>
                <s-table-body>
                  {data.reasons.map((r) => (
                    <s-table-row key={r.reason}>
                      <s-table-cell><LegacyButton tone="grey" onClick={() => setApplied({ ...applied, view: 'data', pay: 'paid', reason: r.reason })}>{r.label}</LegacyButton></s-table-cell>
                      <s-table-cell>{money(r.amountMinor)}</s-table-cell><s-table-cell>{String(r.count)}</s-table-cell>
                    </s-table-row>
                  ))}
                  <s-table-row><s-table-cell><s-text type="strong">Total</s-text></s-table-cell><s-table-cell><s-text type="strong">{money(data.totals.amountMinor ?? 0)}</s-text></s-table-cell><s-table-cell><s-text type="strong">{String(data.totals.count)}</s-text></s-table-cell></s-table-row>
                </s-table-body>
              </s-table>
            ))}

            {data.view === 'brands' && (data.brands.length === 0 ? <EmptyState title="No refunds found." hint="Try other dates." /> : (
              <s-table>
                <s-table-header-row><s-table-header listSlot="primary">Brand</s-table-header><s-table-header format="numeric">Sale</s-table-header><s-table-header format="numeric">Refund Amount</s-table-header><s-table-header format="numeric">Percent</s-table-header></s-table-header-row>
                <s-table-body>
                  {data.brands.map((b) => (
                    <s-table-row key={b.brand}>
                      <s-table-cell><s-text type="strong">{b.brand}</s-text></s-table-cell>
                      <s-table-cell>{money(b.saleMinor)}</s-table-cell><s-table-cell>{money(b.refundMinor)}</s-table-cell>
                      <s-table-cell>{b.percent == null ? '-' : `${b.percent}%`}</s-table-cell>
                    </s-table-row>
                  ))}
                  <s-table-row><s-table-cell><s-text type="strong">Total</s-text></s-table-cell><s-table-cell><s-text type="strong">{money(data.totals.saleMinor ?? 0)}</s-text></s-table-cell><s-table-cell><s-text type="strong">{money(data.totals.refundMinor ?? 0)}</s-text></s-table-cell><s-table-cell></s-table-cell></s-table-row>
                </s-table-body>
              </s-table>
            ))}
          </s-stack>
        </s-section>
      )}
    </s-page>
  );
}
