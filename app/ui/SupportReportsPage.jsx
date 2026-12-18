import { useCallback, useEffect, useState } from 'react';
import LegacyButton from './LegacyButton.jsx';
import { durationText } from '../support/report-rules.js';
import { loadSupportReport, reportCsv } from './support';

const ROW = { display: 'grid', gridTemplateColumns: '1.6fr 0.8fr 0.8fr 0.9fr 1fr 1fr 1fr', gap: 12, alignItems: 'center', padding: '10px 14px', fontSize: 14 };
const Tile = ({ label, value }) => (
  <div style={{ border: '1px solid #dcdcdc', borderRadius: 8, padding: '12px 16px' }}>
    <div style={{ color: '#52606d', fontSize: 13 }}>{label}</div>
    <div style={{ fontSize: 24, fontWeight: 700 }}>{value}</div>
  </div>
);
const Table = ({ title, rows }) => (
  <s-section heading={title}>
    {rows.length === 0 ? <s-text color="subdued">No tickets in these dates.</s-text> : (
      <div style={{ border: '1px solid #dcdcdc', borderRadius: 8, overflowX: 'auto' }}>
        <div style={{ minWidth: 820 }}>
          <div style={{ ...ROW, background: '#f6f6f7', fontWeight: 600, fontSize: 13 }}>
            <span>Name</span><span>Tickets</span><span>To do now</span><span>Resolved</span><span>First action</span><span>First reply</span><span>To resolve</span>
          </div>
          {rows.map((g) => (
            <div key={g.name} style={{ ...ROW, borderTop: '1px solid #ececec' }}>
              <strong>{g.name}</strong><span>{g.created}</span><span>{g.toDo}</span><span>{g.resolved}</span>
              <span>{durationText(g.avgFirstActionHours)}</span><span>{durationText(g.avgFirstReplyHours)}</span><span>{durationText(g.avgResolutionHours)}</span>
            </div>
          ))}
        </div>
      </div>
    )}
  </s-section>
);

// Support reports: tickets that arrived in the chosen days, by department and by person, and how fast the team answers.
export default function SupportReportsPage() {
  const [draft, setDraft] = useState({ from: '', to: '', queue: '' });
  const [applied, setApplied] = useState({ from: '', to: '', queue: '' });
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    const r = await loadSupportReport(applied);
    if (r.ok) { setData(r.data); setError(null); setDraft((d) => ({ ...d, from: r.data.from, to: r.data.to })); } else setError(r.message);
  }, [applied]);
  useEffect(() => { load(); }, [load]);

  function download() {
    const url = URL.createObjectURL(new Blob([reportCsv(data)], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `support_report_${data.from}_to_${data.to}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  const s = data?.summary;
  return (
    <s-page inlineSize="large" heading="Support reports">
      <s-button slot="secondary-actions" href="/support">Support tickets</s-button>
      {error && <s-banner tone="critical" heading="Could not load the report">{error}</s-banner>}
      <s-section>
        <s-stack gap="base">
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 170px), 1fr))', gap: 12, alignItems: 'end' }}>
            <s-date-field label="From" value={draft.from} onChange={(e) => setDraft((d) => ({ ...d, from: e.currentTarget.value }))} />
            <s-date-field label="To" value={draft.to} onChange={(e) => setDraft((d) => ({ ...d, to: e.currentTarget.value }))} />
            <s-select label="Queue" value={draft.queue} onChange={(e) => setDraft((d) => ({ ...d, queue: e.currentTarget.value }))}>
              <s-option value="">Support and sales</s-option><s-option value="support">Support</s-option><s-option value="sales">Sales enquiries</s-option>
            </s-select>
          </div>
          <s-stack direction="inline" gap="base" alignItems="center">
            <LegacyButton tone="navy" onClick={() => setApplied({ ...draft })}>Go</LegacyButton>
            <LegacyButton tone="navy" onClick={download} disabled={!data || undefined}>Download CSV</LegacyButton>
          </s-stack>
          <s-text color="subdued">Tickets that arrived in these days. The last 30 days are shown to start with. "First action" is the first time someone changed or noted the ticket; "first reply" is the first reply to the customer (shown once mail is connected, so it is empty for now).</s-text>
        </s-stack>
      </s-section>
      {s && (
        <s-section>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 170px), 1fr))', gap: 12 }}>
            <Tile label="Tickets arrived" value={s.created} />
            <Tile label="Resolved or closed" value={s.resolved} />
            <Tile label="To do right now (all dates)" value={data.toDoNow} />
            <Tile label="Time to first action" value={durationText(s.avgFirstActionHours)} />
            <Tile label="Time to first reply" value={durationText(s.avgFirstReplyHours)} />
            <Tile label="Time to resolve" value={durationText(s.avgResolutionHours)} />
          </div>
          {data.capped && <s-banner tone="warning">There are more tickets than the report reads (5000). Choose fewer days.</s-banner>}
        </s-section>
      )}
      {data && <Table title="By department" rows={data.byDepartment} />}
      {data && <Table title="By person" rows={data.byPerson} />}
      {data && data.byDay.length > 0 && (
        <s-section heading="By day">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 20px', fontSize: 14 }}>
            {data.byDay.map((d) => <span key={d.day}>{d.day.split('-').reverse().join('/')}: <strong>{d.created}</strong></span>)}
          </div>
        </s-section>
      )}
    </s-page>
  );
}
