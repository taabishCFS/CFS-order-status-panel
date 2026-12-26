import { useCallback, useEffect, useState } from 'react';
import TicketTopicPhotos, { needsPhotos } from './TicketTopicPhotos.jsx';
import { uploadPhotos } from './ticketPhotos';
import LegacyButton from './LegacyButton.jsx';
import Pager from './Pager.jsx';
import { rangeText } from './orderList';
import { useStaff } from './useStaff';
import { STATUS_LABEL, STATUS_TONE, TABS, ago, bulkAssign, bulkNotTicket, changeTicket, checkMail, createTicket, isLate, loadSupportSettings, loadTickets } from './support';

const ROW = { display: 'grid', gridTemplateColumns: '0.3fr 0.5fr 2.4fr 1.4fr 1.2fr 1.1fr 0.9fr 0.9fr', gap: 12, alignItems: 'center', padding: '10px 14px', fontSize: 14 };
const EMPTY_FORM = { mailboxId: '', customerEmail: '', customerName: '', subject: '', bodyText: '', topic: '' };
const FIRST = { tab: 'active', queue: '', department: '', brand: '', owner: '', q: '', page: 1, ps: 20 };

export const StatusBadge = ({ status }) => (
  <span style={{ display: 'inline-block', padding: '2px 9px', borderRadius: 999, fontSize: 12, fontWeight: 600, color: '#fff', background: STATUS_TONE[status] ?? '#475467' }}>{STATUS_LABEL[status] ?? status}</span>
);

// The Support tickets list: every customer enquiry with its department, owner and status, in tabs.
export default function SupportTicketsPage() {
  const staff = useStaff();
  const [applied, setApplied] = useState(FIRST);
  const [search, setSearch] = useState('');
  const [data, setData] = useState(null);
  const [mailboxes, setMailboxes] = useState([]);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [busy, setBusy] = useState(null);
  const [ticked, setTicked] = useState([]);
  const [assignTo, setAssignTo] = useState('');
  const [photos, setPhotos] = useState([]);

  const load = useCallback(async () => {
    const r = await loadTickets(applied);
    if (r.ok) { setData(r.data); setError(null); setTicked([]); } else setError(r.message);
  }, [applied]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { loadSupportSettings().then((r) => { if (r.ok) setMailboxes(r.data.mailboxes.filter((m) => m.active)); }); }, []);

  const counts = data?.counts ?? {};
  const set = (patch) => setApplied((a) => ({ ...a, ...patch, page: 1 }));

  // Refresh: read the connected mailboxes now, then reload the list, and say what happened.
  async function refresh() {
    setBusy('refresh');
    setNotice(null);
    const res = await checkMail();
    await load();
    setBusy(null);
    if (!res.ok) { setNotice({ tone: 'warning', text: `The list was refreshed, but the mailboxes could not be read: ${res.message}` }); return; }
    const b = res.body;
    if (!b.configured) setNotice({ tone: 'info', text: 'List refreshed. Gmail is not set up on the server yet, so no mail was read.' });
    else if (b.problems.length) setNotice({ tone: 'warning', text: `List refreshed. Problems reading mail: ${b.problems.join('; ')}` });
    else setNotice({ tone: 'success', text: `Refreshed. ${b.mailboxes} mailbox${b.mailboxes === 1 ? '' : 'es'} checked: ${b.read} message${b.read === 1 ? '' : 's'} read, ${b.created} new ticket${b.created === 1 ? '' : 's'}.` });
  }

  // Give a ticket to someone (or to nobody) straight from the list.
  async function assign(row, staffId) {
    setBusy(`own-${row.id}`);
    const res = await changeTicket(row.id, staffId ? { action: 'owner', staffId } : { action: 'owner', staffId: '' });
    setBusy(null);
    if (!res.ok) setNotice({ tone: 'critical', text: res.message });
    load();
  }

  // Give every ticked ticket to one person (or to nobody).
  async function assignTicked() {
    setBusy('bulk');
    const res = await bulkAssign(ticked, assignTo);
    setBusy(null);
    if (!res.ok) { setNotice({ tone: 'critical', text: res.message }); return; }
    setNotice({ tone: 'success', text: `${res.body.changed} ticket${res.body.changed === 1 ? '' : 's'} given to ${assignTo ? data.staff.find((s) => s.staffId === assignTo)?.name ?? 'that person' : 'nobody'}.` });
    load();
  }

  // Tickets that are not customers (stock lists, supplier mail): block their senders from now on and close what they sent.
  async function notTickets() {
    setBusy('not');
    const res = await bulkNotTicket(ticked);
    setBusy(null);
    if (!res.ok) { setNotice({ tone: 'critical', text: res.message }); return; }
    setNotice({ tone: 'success', text: `${res.body.closed} ticket${res.body.closed === 1 ? '' : 's'} closed and ${res.body.senders} sender${res.body.senders === 1 ? '' : 's'} blocked. Their mail will no longer become tickets. You can undo a block under Support settings.` });
    load();
  }

  async function submit() {
    if (!form.mailboxId) { setNotice({ tone: 'critical', text: 'Choose a mailbox.' }); return; }
    if (!form.topic) { setNotice({ tone: 'critical', text: 'Choose what the ticket is about.' }); return; }
    if (needsPhotos(form.topic) && photos.length === 0) { setNotice({ tone: 'critical', text: 'Add at least one photo: this kind of ticket needs one.' }); return; }
    setBusy('add');
    const up = await uploadPhotos(photos, '/api/support-tickets');
    if (!up.ok) { setBusy(null); setNotice({ tone: 'critical', text: up.message }); return; }
    const res = await createTicket({ ...form, photos: up.photos });
    setBusy(null);
    if (!res.ok) { setNotice({ tone: 'critical', text: res.message }); return; }
    setNotice({ tone: 'success', text: 'Ticket logged.' });
    setAdding(false);
    setForm(EMPTY_FORM);
    setPhotos([]);
    load();
  }

  return (
    <s-page inlineSize="large" heading="Support tickets">
      {error && <s-banner tone="critical" heading="Could not load the tickets">{error}</s-banner>}
      {notice && <s-banner tone={notice.tone} dismissible onDismiss={() => setNotice(null)}>{notice.text}</s-banner>}
      <s-section>
        <s-stack gap="base">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {TABS.filter((t) => t.key !== 'flagged' || data?.manager).map((t) => (
              <button key={t.key} type="button" onClick={() => set({ tab: t.key })} style={{ cursor: 'pointer', border: '1px solid #c9ced6', borderRadius: 999, padding: '6px 14px', fontSize: 13, fontWeight: 600, color: applied.tab === t.key ? '#fff' : '#2f3b4a', background: applied.tab === t.key ? '#2f4560' : '#fff' }}>
                {t.label} <span style={{ opacity: 0.8 }}>{counts[t.key === 'active' ? 'active' : t.key] ?? 0}</span>
              </button>
            ))}
          </div>
          {data?.people?.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
              <span style={{ fontSize: 13, color: '#52606d' }}>{applied.tab === 'flagged' ? 'Flagged by person:' : 'Open tickets by person:'}</span>
              {data.people.map((p) => {
                const n = applied.tab === 'flagged' ? p.flagged : p.open;
                const key = p.staffId ?? 'none';
                const on = applied.owner === key;
                return (
                  <button key={key} type="button" onClick={() => set({ owner: on ? '' : key })} style={{ cursor: 'pointer', border: '1px solid #c9ced6', borderRadius: 999, padding: '4px 12px', fontSize: 13, fontWeight: 600, color: on ? '#fff' : n ? '#2f3b4a' : '#8a94a0', background: on ? '#2f4560' : '#fff' }}>
                    {p.name} <span style={{ opacity: 0.8 }}>{n}</span>
                  </button>
                );
              })}
            </div>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 170px), 1fr))', gap: 12, alignItems: 'end' }}>
            <s-select label="Queue" value={applied.queue} onChange={(e) => set({ queue: e.currentTarget.value })}>
              <s-option value="">Support and sales</s-option><s-option value="support">Support</s-option><s-option value="sales">Sales enquiries</s-option>
            </s-select>
            <s-select label="Department" value={applied.department} onChange={(e) => set({ department: e.currentTarget.value })}>
              <s-option value="">All departments</s-option><s-option value="none">Unsorted</s-option>
              {(data?.departments ?? []).map((d) => <s-option key={d.name} value={d.name}>{d.name}</s-option>)}
            </s-select>
            <s-select label="Brand" value={applied.brand} onChange={(e) => set({ brand: e.currentTarget.value })}>
              <s-option value="">All brands</s-option>
              {(data?.brands ?? []).map((b) => <s-option key={b} value={b}>{b}</s-option>)}
            </s-select>
            <s-select label="Owner" value={applied.owner} onChange={(e) => set({ owner: e.currentTarget.value })}>
              <s-option value="">Everyone</s-option><s-option value="none">Nobody</s-option>
              {(data?.staff ?? []).map((s) => <s-option key={s.staffId} value={s.staffId}>{s.name}</s-option>)}
            </s-select>
            <s-text-field label="Search" placeholder="Ticket no, subject or customer" value={search} onInput={(e) => setSearch(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === 'Enter') set({ q: search }); }} />
          </div>
          <s-stack direction="inline" gap="base" alignItems="center">
            <LegacyButton tone="navy" onClick={() => set({ q: search })}>Search</LegacyButton>
            <LegacyButton tone="grey" onClick={() => { setSearch(''); setApplied(FIRST); }}>Clear</LegacyButton>
            <LegacyButton tone="green" onClick={() => setAdding((v) => !v)} disabled={!staff || undefined}>{adding ? 'Cancel' : 'Log a ticket'}</LegacyButton>
            <LegacyButton tone="grey" onClick={refresh} loading={busy === 'refresh' || undefined}>Refresh</LegacyButton>
          </s-stack>
          {adding && (
            <div style={{ border: '1px solid #dcdcdc', borderRadius: 8, padding: 14, display: 'grid', gap: 12 }}>
              <s-text>Use this for a phone call or a website form. Emails will arrive here by themselves once a mailbox is connected.</s-text>
              <s-select label="Mailbox" value={form.mailboxId} onChange={(e) => { const v = e.currentTarget.value; setForm((f) => ({ ...f, mailboxId: v })); }}>
                <s-option value="">Choose a mailbox</s-option>
                {mailboxes.map((m) => <s-option key={m.id} value={m.id}>{m.name} ({m.address})</s-option>)}
              </s-select>
              <s-text-field label="Customer email" value={form.customerEmail} onInput={(e) => { const v = e.currentTarget.value; setForm((f) => ({ ...f, customerEmail: v })); }} />
              <s-text-field label="Customer name" value={form.customerName} onInput={(e) => { const v = e.currentTarget.value; setForm((f) => ({ ...f, customerName: v })); }} />
              <s-text-field label="Subject" value={form.subject} onInput={(e) => { const v = e.currentTarget.value; setForm((f) => ({ ...f, subject: v })); }} />
              <s-text-area label="What they said" rows="4" value={form.bodyText} onInput={(e) => { const v = e.currentTarget.value; setForm((f) => ({ ...f, bodyText: v })); }} />
              <TicketTopicPhotos topic={form.topic} onTopic={(topic) => setForm((f) => ({ ...f, topic }))} files={photos} onFiles={setPhotos} />
              <div><LegacyButton tone="navy" onClick={submit} loading={busy === 'add' || undefined} disabled={busy === 'add' || undefined}>Save ticket</LegacyButton></div>
            </div>
          )}
        </s-stack>
      </s-section>
      <s-section>
        <s-stack gap="base">
          <s-stack direction="inline" gap="base" alignItems="center">
            <s-text>{data ? rangeText(data.page, data.ps, data.total, false) : 'Loading...'}</s-text>
            {applied.q.trim() && <s-badge tone="info">Searching all tickets for "{applied.q.trim()}" (every tab, customer and supplier)</s-badge>}
            {data && data.pageCount > 1 && <Pager page={data.page} pageCount={data.pageCount} all={false} onPage={(page) => setApplied((a) => ({ ...a, page }))} />}
          </s-stack>
          {data && data.rows.length === 0 && <s-text>No tickets here. They appear when a customer email arrives, or when staff log one.</s-text>}
          {data && data.rows.length > 0 && ticked.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'end', border: '1px solid #b8c7e0', background: '#f3f7fd', borderRadius: 8, padding: 12 }}>
              <strong>{ticked.length} ticked</strong>
              <s-select label="Give them to" value={assignTo} onChange={(e) => setAssignTo(e.currentTarget.value)}>
                <s-option value="">Nobody</s-option>
                {data.staff.map((s) => <s-option key={s.staffId} value={s.staffId}>{s.name}</s-option>)}
              </s-select>
              <LegacyButton tone="navy" onClick={assignTicked} loading={busy === 'bulk' || undefined} disabled={!staff || undefined}>Assign ticked</LegacyButton>
              <LegacyButton tone="grey" onClick={() => setTicked([])}>Clear ticks</LegacyButton>
              <LegacyButton tone="grey" onClick={notTickets} loading={busy === 'not' || undefined} disabled={!staff || undefined}>Not a ticket: block sender</LegacyButton>
            </div>
          )}
          {data && data.rows.length > 0 && (
            <div style={{ border: '1px solid #dcdcdc', borderRadius: 8, overflowX: 'auto' }}>
              <div style={{ minWidth: 1000 }}>
                <div style={{ ...ROW, background: '#f6f6f7', fontWeight: 600, fontSize: 13 }}>
                  <span><input type="checkbox" aria-label="Tick all tickets on this page" checked={ticked.length === data.rows.length} onChange={(e) => setTicked(e.target.checked ? data.rows.map((r) => r.id) : [])} /></span><span>No.</span><span>Subject and customer</span><span>Department and brand</span><span>Owner</span><span>Status</span><span>Last message</span><span>Waiting</span>
                </div>
                {data.rows.map((r) => (
                  <div key={r.id} style={{ ...ROW, borderTop: '1px solid #ececec' }}>
                    <span><input type="checkbox" aria-label={`Tick ticket ${r.number}`} checked={ticked.includes(r.id)} onChange={(e) => setTicked((t) => (e.target.checked ? [...t, r.id] : t.filter((x) => x !== r.id)))} /></span>
                    <span>#{r.number}</span>
                    <span style={{ minWidth: 0 }}>
                      <s-link href={`/support/${r.id}`}><strong>{r.subject}</strong></s-link>{r.priority === 'high' && <span style={{ marginLeft: 6, color: '#b42318', fontSize: 12, fontWeight: 700 }}>HIGH</span>}{r.kind === 'supplier' && <span style={{ marginLeft: 6, color: '#7a4b6d', fontSize: 11, fontWeight: 700 }}>SUPPLIER</span>}
                      <div style={{ color: '#52606d', fontSize: 13, overflowWrap: 'anywhere' }}>{r.customerName ? `${r.customerName} · ` : ''}{r.customerEmail}</div>
                    </span>
                    <span>{r.department ?? <span style={{ color: '#b54708' }}>Unsorted</span>}{r.queue === 'sales' ? ' (sales)' : ''}{r.brands.length > 0 && <div style={{ color: '#52606d', fontSize: 12 }}>{r.brands.join(', ')}</div>}</span>
                    <span>
                      <s-select label={`Owner of ticket ${r.number}`} labelAccessibilityVisibility="exclusive" value={r.ownerId ?? ''} disabled={!staff || busy === `own-${r.id}` || undefined} onChange={(e) => assign(r, e.currentTarget.value)}>
                        <s-option value="">Nobody</s-option>
                        {data.staff.map((s) => <s-option key={s.staffId} value={s.staffId}>{s.name}</s-option>)}
                      </s-select>
                      {r.ownerId && <div style={{ color: '#52606d', fontSize: 12 }}>{r.assignedBy === 'manual' ? 'Assigned by hand' : 'Assigned automatically'}</div>}
                    </span>
                    <span><StatusBadge status={r.status} /></span>
                    <span>{ago(r.lastMessageAt)} ago</span>
                    <span style={{ color: isLate(r) || r.overdue ? '#b42318' : '#52606d', fontWeight: isLate(r) || r.overdue ? 700 : 400 }}>{r.waiting ? `${ago(r.lastCustomerAt)}` : '-'}{r.overdue && <div style={{ fontSize: 12 }}>Over 24 h</div>}</span>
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
