import { useCallback, useEffect, useState } from 'react';
import LegacyButton from './LegacyButton.jsx';
import Pager from './Pager.jsx';
import { rangeText } from './orderList';
import { loadLogins, loginsCsv, visitLength, when } from './loginActivity';

const EMPTY = { user: '', keyword: '', from: '', to: '' };
const ROW = { display: 'grid', gridTemplateColumns: '1.3fr 1.2fr 1fr 1.2fr 1fr 1fr 0.8fr', gap: 12, alignItems: 'center', padding: '10px 14px', fontSize: 14 };

// Admin Login Activity: who opened the app, from where and on which store, and when they were last active. Managers only.
export default function LoginActivityPage() {
  const [draft, setDraft] = useState(EMPTY);
  const [applied, setApplied] = useState({ ...EMPTY, page: 1, ps: 20 });
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await loadLogins(applied);
    if (r.ok) { setData(r.data); setError(null); } else setError(r.message);
  }, [applied]);
  useEffect(() => { load(); }, [load]);

  async function download() {
    setBusy(true);
    const r = await loadLogins({ ...applied, all: true });
    setBusy(false);
    if (!r.ok) { setError(r.message); return; }
    const url = URL.createObjectURL(new Blob([loginsCsv(r.data.rows)], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `login_activity_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  const go = () => setApplied({ ...draft, page: 1, ps: applied.ps });
  const clear = () => { setDraft(EMPTY); setApplied({ ...EMPTY, page: 1, ps: applied.ps }); };

  return (
    <s-page inlineSize="large" heading="Admin Login Activity">
      <s-button slot="secondary-actions" href="/dashboard">Dashboard</s-button>
      {error && <s-banner tone="critical" heading="Could not load the login activity">{error}</s-banner>}
      <s-section>
        <s-stack gap="base">
          <s-text>Each row is one visit: the first time a person opened the app after 30 minutes away. "Last active" is the last time the app heard from them in that visit (the app does not know exactly when someone leaves). Only managers can see this page.</s-text>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 170px), 1fr))', gap: 12, alignItems: 'end' }}>
            <s-select label="User" value={draft.user} onChange={(e) => setDraft((d) => ({ ...d, user: e.currentTarget.value }))}>
              <s-option value="">All users</s-option>
              {(data?.users ?? []).map((u) => <s-option key={u.staffId} value={u.staffId}>{u.name}</s-option>)}
            </s-select>
            <s-text-field label="Name, IP or store" value={draft.keyword} onInput={(e) => setDraft((d) => ({ ...d, keyword: e.currentTarget.value }))} />
            <s-date-field label="From" value={draft.from} onChange={(e) => setDraft((d) => ({ ...d, from: e.currentTarget.value }))} />
            <s-date-field label="To" value={draft.to} onChange={(e) => setDraft((d) => ({ ...d, to: e.currentTarget.value }))} />
          </div>
          <s-stack direction="inline" gap="base" alignItems="center">
            <LegacyButton tone="navy" onClick={go}>Go</LegacyButton>
            <LegacyButton tone="grey" onClick={clear}>Clear</LegacyButton>
            <s-select label="Per page" labelAccessibilityVisibility="exclusive" value={String(applied.ps)} onChange={(e) => setApplied((a) => ({ ...a, ps: Number(e.currentTarget.value), page: 1 }))}>
              {[20, 50, 100].map((n) => <s-option key={n} value={String(n)}>{n} per page</s-option>)}
            </s-select>
            <LegacyButton tone="navy" onClick={download} disabled={!data || data.total === 0 || undefined} loading={busy || undefined}>Download CSV</LegacyButton>
          </s-stack>
        </s-stack>
      </s-section>
      <s-section>
        <s-stack gap="base">
          <s-stack direction="inline" gap="base" alignItems="center">
            <s-text>{data ? rangeText(data.page, data.ps, data.total, false) : 'Loading...'}</s-text>
            {data && data.pageCount > 1 && <Pager page={data.page} pageCount={data.pageCount} all={false} onPage={(page) => setApplied((a) => ({ ...a, page }))} />}
          </s-stack>
          {data && data.rows.length === 0 && <s-text>No logins found. Visits are recorded from the day this page was added.</s-text>}
          {data && data.rows.length > 0 && (
            <div style={{ border: '1px solid #dcdcdc', borderRadius: 8, overflowX: 'auto' }}>
              <div style={{ minWidth: 860 }}>
                <div style={{ ...ROW, background: '#f6f6f7', fontWeight: 600, fontSize: 13 }}>
                  <span>User</span><span>Store</span><span>IP address</span><span>Device</span><span>Signed in</span><span>Last active</span><span>Visit</span>
                </div>
                {data.rows.map((r) => (
                  <div key={r.id} style={{ ...ROW, borderTop: '1px solid #ececec' }}>
                    <strong>{r.name}</strong>
                    <span style={{ color: '#52606d', wordBreak: 'break-all' }}>{r.store}</span>
                    <span>{r.ip || '-'}</span>
                    <span>{r.device || '-'}</span>
                    <span>{when(r.loggedInAt)}</span>
                    <span>{when(r.lastSeenAt)}</span>
                    <span>{visitLength(r.loggedInAt, r.lastSeenAt)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
          {data && data.pageCount > 1 && <Pager page={data.page} pageCount={data.pageCount} all={false} onPage={(page) => setApplied((a) => ({ ...a, page }))} />}
        </s-stack>
      </s-section>
    </s-page>
  );
}
