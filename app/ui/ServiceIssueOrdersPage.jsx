import LegacyButton from './LegacyButton.jsx';
import { useCallback, useEffect, useRef, useState } from 'react';
import OrderTab from './OrderTab.jsx';
import { labelFor } from '../../extensions/cfs-order-status/src/statuses';
import EmptyState from './EmptyState.jsx';
import Pager from './Pager.jsx';
import { DownloadIcon, ReportCss, pillColor } from './LegacyReport.jsx';
import { formatDate, statusTone } from './orderList';
import { loadServiceOrders, serviceOrdersLink } from './serviceIssueOrders';

const orderUrl = (gid) => `/orders/${gid.split('/').pop()}`;
const dmy = (d) => (d ? d.split('-').reverse().join('/') : '');

// Service Issue Orders (old Order menu "Service Issue (Sameer)"): every item of a replacement or Service Issue order, and how long it took.
export default function ServiceIssueOrdersPage() {
  const empty = { from: '', to: '', takenBy: '', q: '', page: 1, all: false };
  const [query, setQuery] = useState(empty);
  const [draft, setDraft] = useState({ from: '', to: '', q: '' });
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [link, setLink] = useState(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(null); // 'refresh' | 'csv'
  const [picked, setPicked] = useState([]); // line ids of the ticked rows

  const latest = useRef(0);
  const load = useCallback(async () => {
    const mine = ++latest.current;
    setLoading(true);
    const res = await loadServiceOrders(query);
    if (mine !== latest.current) return;
    setLoading(false);
    if (res.ok) { setData(res.data); setError(null); setPicked([]); } else setError(res.message);
  }, [query]);
  useEffect(() => { load(); }, [load]);

  const rows = data?.rows ?? [];
  const change = (next) => { setLink(null); setQuery((q) => ({ ...q, page: 1, all: false, ...next })); };
  const search = () => change({ from: draft.from || draft.to, to: draft.to || draft.from, q: draft.q });
  const reset = () => { setDraft({ from: '', to: '', q: '' }); change(empty); };

  async function csv() {
    setBusy('csv');
    const res = await serviceOrdersLink({ ...query, ids: picked });
    setBusy(null);
    if (!res.ok) { setLink(null); setNotice({ tone: 'critical', text: res.message }); return; }
    setLink(res.data);
    setNotice({ tone: 'success', text: 'Your file is ready (the link works for 5 minutes).' });
  }

  const first = data && data.total > 0 ? (query.all ? 1 : (data.page - 1) * data.size + 1) : 0;
  const last = data ? (query.all ? rows.length : Math.min(data.page * data.size, data.total)) : 0;
  const allPicked = rows.length > 0 && picked.length === rows.length;
  const toggle = (id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  return (
    <s-page inlineSize="large" heading="Service Issue Orders">
      <s-button slot="secondary-actions" href="/dashboard">Dashboard</s-button>
      <s-button slot="secondary-actions" href="/service-issues">Service Issue Report</s-button>
      <s-button slot="primary-action" loading={(loading && busy === 'refresh') || undefined} onClick={async () => { setBusy('refresh'); try { await load(); } finally { setBusy(null); } }}>Refresh</s-button>
      {error && <s-banner tone="critical" heading="Could not load the list">{error}</s-banner>}
      {notice && (
        <s-banner tone={notice.tone} dismissible onDismiss={() => setNotice(null)}>
          {notice.text}
          {link && notice.tone === 'success' && <s-link href={link.url} target="_blank">Download the file</s-link>}
        </s-banner>
      )}

      <ReportCss />
      <div className="lr-title">
        <h2>Service Issue</h2>
        <span className="lr-count">{data ? (data.total ? `${first} - ${last} Records Of ${data.total}` : '0 Records') : 'Loading...'}</span>
        <span className="lr-grow" />
        {data && data.pageCount > 1 && <Pager page={data.page} pageCount={data.pageCount} all={query.all} onPage={(p) => setQuery((q) => ({ ...q, page: p, all: false }))} onAll={() => setQuery((q) => ({ ...q, all: true }))} />}
        <span className="lr-grow" />
        <DownloadIcon busy={busy === 'csv'} onClick={csv} label={picked.length ? `Download the ${picked.length} ticked` : 'Download all that match'} />
      </div>

      <div className="lr-band">
        <div className="lr-white">
          <label className="lr-lab" htmlFor="si-from">Date</label>
          <input id="si-from" type="date" aria-label="Sup. expected from" title="Sup. expected from" value={draft.from} onChange={(e) => { const v = e.target.value; setDraft((d) => ({ ...d, from: v })); }} />
          <input type="date" aria-label="To" title="To" value={draft.to} onChange={(e) => { const v = e.target.value; setDraft((d) => ({ ...d, to: v })); }} />
          <LegacyButton tone="navy" onClick={search}>GO</LegacyButton>
          <input type="search" placeholder="Order no." aria-label="Order no." value={draft.q} onChange={(e) => { const v = e.target.value; setDraft((d) => ({ ...d, q: v })); }} onKeyDown={(e) => { if (e.key === 'Enter') search(); }} style={{ width: 160 }} />
          <span className="lr-grow" style={{ flex: '1 1 auto' }} />
          <label className="lr-lab" htmlFor="si-taker">Order Taken By</label>
          <select id="si-taker" value={query.takenBy} onChange={(e) => change({ takenBy: e.target.value })}>
            <option value="">-- All --</option>
            {(data?.takers ?? []).map((t) => <option key={t} value={t}>{t.toUpperCase()}</option>)}
          </select>
          <button type="button" className="lr-reset" onClick={reset}>RESET &gt;&gt;</button>
        </div>
      </div>

      {data && rows.length === 0 ? (
        <EmptyState title="No service issue items" hint="No replacement or Service Issue order matches. Change the filters or press Reset." />
      ) : (
        <div className="lr-wrap">
          <table className="lr-tbl lr-center">
            <thead>
              <tr>
                <th className="lr-c"><input type="checkbox" aria-label="Tick all on this page" checked={allPicked} onChange={() => setPicked(allPicked ? [] : rows.map((r) => r.lineId))} /></th>
                <th className="lr-c">Date</th><th className="lr-c">Order No</th><th className="lr-c">Order Taken By</th><th className="lr-c">Status</th><th className="lr-c">Sup. Expected Date</th><th className="lr-c">Completed Date</th><th className="lr-c">Process Duration</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.lineId}>
                  <td><input type="checkbox" aria-label={`Tick ${r.orderName}`} checked={picked.includes(r.lineId)} onChange={() => toggle(r.lineId)} /></td>
                  <td>{formatDate(r.orderDate)}</td>
                  <td><s-link href={orderUrl(r.orderId)}>{r.orderName}</s-link><OrderTab gid={r.orderId} /></td>
                  <td>{r.takenBy ? r.takenBy.toUpperCase() : ''}</td>
                  <td>{r.statusId ? <span className={`lr-pill ${pillColor(labelFor(r.statusId))}`}>{labelFor(r.statusId)}</span> : <span className="lr-none">Not set</span>}</td>
                  <td>{dmy(r.expectedDate)}</td>
                  <td>{r.finishedAt ? formatDate(r.finishedAt) : ''}</td>
                  <td>{r.days === null ? <span className="lr-none">Not known</span> : r.days}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </s-page>
  );
}
