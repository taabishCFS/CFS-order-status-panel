import { useCallback, useEffect, useState } from 'react';
import { PageBar, usePaged } from './usePaged.jsx';
import EmptyState from './EmptyState.jsx';
import LegacyButton from './LegacyButton.jsx';
import { formatMoney } from './orderList';
import { ukToday } from './orderReports';
import { SHORTCUTS, shortcutRange } from './supplierSales';
import { loadStockReport, stockCsv } from './containerStockReport';

const money = (m) => (m == null ? '-' : formatMoney(m, 'GBP'));
const dmy = (iso) => iso.split('-').reverse().join('/');
const back30 = (today) => new Date(Date.parse(`${today}T00:00:00Z`) - 30 * 86400000).toISOString().slice(0, 10);

// Container Stock Report (old Downloads menu, containerStockReport.php): per container product, what is in stock, on the water and sold in the dates chosen.
export default function ContainerStockReportPage() {
  const today = ukToday();
  const start = { from: back30(today), to: today, view: 'data', factory: '' };
  const [draft, setDraft] = useState(start);
  const [applied, setApplied] = useState(start);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');

  const load = useCallback(async () => {
    const res = await loadStockReport(applied);
    setBusy(false);
    if (res.ok) { setData(res.data); setError(null); } else setError(res.message);
  }, [applied]);
  useEffect(() => { setBusy(true); load(); }, [load]);

  const go = () => {
    if (!draft.from || !draft.to) { setNotice('Choose the From and To dates.'); return; }
    if (draft.to < draft.from) { setNotice('To Date must be >= From Date'); return; }
    setNotice(null);
    setApplied(draft);
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([stockCsv(data)], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `Container_Stock_${data.view}_${data.from}_to_${data.to}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };
  const q = search.trim().toLowerCase();
  const rows = (data?.rows ?? []).filter((r) => !q || `${r.name} ${r.code} ${r.sku} ${r.factory}`.toLowerCase().includes(q));
  const pg = usePaged(rows);
  const t = data?.totals;

  return (
    <s-page inlineSize="large" heading="Container Stock Report">
      <s-button slot="secondary-actions" href="/dashboard">Dashboard</s-button>
      {error && <s-banner tone="critical" heading="Could not load the report">{error}</s-banner>}
      {notice && <s-banner tone="warning" dismissible onDismiss={() => setNotice(null)}>{notice}</s-banner>}
      <s-section>
        <s-stack gap="base">
          <s-stack direction="inline" gap="base" alignItems="end">
            <s-date-field label="Sold from" value={draft.from} onChange={(e) => setDraft({ ...draft, from: e.currentTarget.value })} />
            <s-date-field label="To" value={draft.to} onChange={(e) => setDraft({ ...draft, to: e.currentTarget.value })} />
            <s-select label="Report" value={draft.view} onChange={(e) => setDraft({ ...draft, view: e.currentTarget.value })}>
              <s-option value="data">Data</s-option><s-option value="reports">Reports (per factory)</s-option>
            </s-select>
            <s-select label="Factory" value={draft.factory} onChange={(e) => setDraft({ ...draft, factory: e.currentTarget.value })}>
              <s-option value="">All factories</s-option>
              {(data?.factoryChoices ?? []).map((f) => <s-option key={f} value={f}>{f}</s-option>)}
            </s-select>
            <LegacyButton tone="navy" onClick={go} loading={busy || undefined}>Go</LegacyButton>
          </s-stack>
          <s-stack direction="inline" gap="small-200">
            {SHORTCUTS.map(([label, preset]) => <LegacyButton tone="grey" key={label} onClick={() => setDraft({ ...draft, ...shortcutRange(preset, today) })}>{label}</LegacyButton>)}
          </s-stack>
          <s-text color="subdued">In stock is container stock whose expected date is today or earlier; on the water has a later date. Sold counts what was given to orders in the dates chosen. Total Cost and Total Selling cover in stock plus on the water.</s-text>
        </s-stack>
      </s-section>

      {data && (
        <s-section heading={`${data.view === 'data' ? 'Data' : 'Reports'} · sold ${dmy(data.from)} — ${dmy(data.to)}`}>
          <s-stack gap="base">
            <s-stack direction="inline" gap="base" alignItems="end">
              {data.view === 'data' && <s-text-field label="Search" value={search} onInput={(e) => setSearch(e.currentTarget.value)} />}
              <LegacyButton tone="navy" onClick={download}>Export To CSV</LegacyButton>
              <s-text>{t.products} products · {t.inStock} in stock · {t.onWater} on water · {t.sold} sold · cost {money(t.totalCostMinor)} · selling {money(t.totalSellingMinor)}</s-text>
            </s-stack>
            {data.view === 'data' && (rows.length === 0 ? <EmptyState title="No container stock found." hint="Add stock on the Containers page." /> : (
              <s-stack gap="base"><PageBar pg={pg} />
              <s-table>
                <s-table-header-row>
                  {['Products', 'Factory', 'Code', 'WHS', 'CBM / Product', 'Landed Cost', 'Selling Price', 'QTY Instock', 'QTY On Water', 'QTY Sold', 'Total Cost', 'Total Selling', 'Total Sold Price'].map((h, i) => <s-table-header key={h} listSlot={i === 0 ? 'primary' : undefined}>{h}</s-table-header>)}
                </s-table-header-row>
                <s-table-body>
                  {pg.items.map((r) => (
                    <s-table-row key={`${r.factory}|${r.code}`}>
                      <s-table-cell>{r.name}</s-table-cell><s-table-cell>{r.factory}</s-table-cell><s-table-cell>{r.code}</s-table-cell><s-table-cell>{r.warehouse}</s-table-cell>
                      <s-table-cell>{r.cbm ?? '-'}</s-table-cell><s-table-cell>{money(r.costMinor)}</s-table-cell><s-table-cell>{money(r.priceMinor)}</s-table-cell>
                      <s-table-cell>{String(r.inStock)}</s-table-cell><s-table-cell>{String(r.onWater)}</s-table-cell><s-table-cell>{String(r.sold)}</s-table-cell>
                      <s-table-cell>{money(r.totalCostMinor)}</s-table-cell><s-table-cell>{money(r.totalSellingMinor)}</s-table-cell><s-table-cell>{money(r.soldMinor)}</s-table-cell>
                    </s-table-row>
                  ))}
                </s-table-body>
              </s-table></s-stack>
            ))}
            {data.view === 'reports' && (data.factories.length === 0 ? <EmptyState title="No container stock found." hint="Add stock on the Containers page." /> : (
              <s-table>
                <s-table-header-row>
                  {['Factory', 'Products', 'QTY Instock', 'QTY On Water', 'QTY Sold', 'Total Cost', 'Total Selling', 'Total Sold Price'].map((h, i) => <s-table-header key={h} listSlot={i === 0 ? 'primary' : undefined}>{h}</s-table-header>)}
                </s-table-header-row>
                <s-table-body>
                  {data.factories.map((f) => (
                    <s-table-row key={f.factory}>
                      <s-table-cell><s-text type="strong">{f.factory}</s-text></s-table-cell><s-table-cell>{String(f.products)}</s-table-cell><s-table-cell>{String(f.inStock)}</s-table-cell>
                      <s-table-cell>{String(f.onWater)}</s-table-cell><s-table-cell>{String(f.sold)}</s-table-cell><s-table-cell>{money(f.totalCostMinor)}</s-table-cell>
                      <s-table-cell>{money(f.totalSellingMinor)}</s-table-cell><s-table-cell>{money(f.soldMinor)}</s-table-cell>
                    </s-table-row>
                  ))}
                </s-table-body>
              </s-table>
            ))}
          </s-stack>
        </s-section>
      )}
    </s-page>
  );
}
