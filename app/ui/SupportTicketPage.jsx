import { useCallback, useEffect, useState } from 'react';
import LegacyButton from './LegacyButton.jsx';
import { orderPath } from './orderLink';
import { useStaff } from './useStaff';
import { StatusBadge } from './SupportTicketsPage.jsx';
import { STATUS_LABEL, changeTicket, loadTicket, when } from './support';

const KIND = { created: 'Created', assigned: 'Owner', status: 'Status', department: 'Department', note: 'Note added', linked: 'Order linked', unlinked: 'Order unlinked', reopened: 'Reopened', merged: 'Merged' };

// One ticket: the conversation, who owns it, its status and department, the orders it is about, internal notes and the history.
export default function SupportTicketPage({ id }) {
  const staff = useStaff();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(null);
  const [note, setNote] = useState('');
  const [orderName, setOrderName] = useState('');
  const [mergeInto, setMergeInto] = useState('');

  const load = useCallback(async () => {
    const r = await loadTicket(id);
    if (r.ok) { setData(r.data); setError(null); } else setError(r.message);
  }, [id]);
  useEffect(() => { load(); }, [load]);

  async function act(key, change, done) {
    setBusy(key);
    setNotice(null);
    const res = await changeTicket(id, change);
    setBusy(null);
    if (!res.ok) { setNotice({ tone: 'critical', text: res.message }); return false; }
    if (done) done();
    await load();
    return true;
  }

  const t = data?.ticket;
  const verified = Boolean(staff);
  return (
    <s-page inlineSize="large" heading={t ? `Ticket #${t.number}` : 'Ticket'}>
      <s-button slot="secondary-actions" href="/support">All tickets</s-button>
      {error && <s-banner tone="critical" heading="Could not load the ticket">{error}</s-banner>}
      {notice && <s-banner tone={notice.tone} dismissible onDismiss={() => setNotice(null)}>{notice.text}</s-banner>}
      {!verified && staff !== undefined && <s-banner tone="warning">Shopify did not say who is signed in, so changes are switched off.</s-banner>}
      {t?.mergedInto && <s-banner tone="info">This ticket was merged into <s-link href={`/support/${t.mergedInto.id}`}>ticket #{t.mergedInto.number}</s-link>. Its messages are there now.</s-banner>}
      {t && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))', gap: 16, alignItems: 'start' }}>
          <div style={{ display: 'grid', gap: 16, gridColumn: 'span 2', minWidth: 0 }}>
            <s-section heading={t.subject}>
              <s-stack gap="base">
                <s-text color="subdued">{t.customerName ? `${t.customerName} · ` : ''}{t.customerEmail} · to {t.mailbox?.name ?? 'a mailbox'}{t.mailbox ? ` (${t.mailbox.address})` : ''}</s-text>
                {data.messages.map((m) => (
                  <div key={m.id} style={{ border: '1px solid #dcdcdc', borderLeft: `4px solid ${m.direction === 'in' ? '#175cd3' : m.direction === 'out' ? '#067647' : '#b54708'}`, borderRadius: 6, padding: '10px 14px', background: m.direction === 'note' ? '#fffaeb' : '#fff' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 13, color: '#52606d', flexWrap: 'wrap' }}>
                      <strong style={{ color: '#1c2430' }}>{m.direction === 'in' ? (m.authorName || m.fromAddr || 'Customer') : m.direction === 'out' ? `Reply by ${m.authorName || 'the team'}` : `Internal note by ${m.authorName || 'staff'}`}</strong>
                      <span>{when(m.sentAt)}</span>
                    </div>
                    <div style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', marginTop: 6, fontSize: 14 }}>{m.bodyText}</div>
                  </div>
                ))}
              </s-stack>
            </s-section>
            <s-section heading="Internal note">
              <s-stack gap="base">
                <s-text color="subdued">Only the team sees this. Replying to the customer from the app comes later; for now reply from the mailbox.</s-text>
                <s-text-area label="Note" labelAccessibilityVisibility="exclusive" rows="3" value={note} onInput={(e) => setNote(e.currentTarget.value)} />
                <div><LegacyButton tone="navy" onClick={() => act('note', { action: 'note', text: note }, () => setNote(''))} loading={busy === 'note' || undefined} disabled={!verified || !note.trim() || undefined}>Add note</LegacyButton></div>
              </s-stack>
            </s-section>
          </div>
          <div style={{ display: 'grid', gap: 16, minWidth: 0 }}>
            <s-section heading="Handling">
              <s-stack gap="base">
                <div><StatusBadge status={t.status} /></div>
                <s-select label="Status" value={t.status} disabled={!verified || busy === 'status' || undefined} onChange={(e) => act('status', { action: 'status', status: e.currentTarget.value })}>
                  {Object.entries(STATUS_LABEL).map(([k, v]) => <s-option key={k} value={k}>{v}</s-option>)}
                </s-select>
                <s-select label="Department" value={t.department ?? ''} disabled={!verified || busy === 'department' || undefined} onChange={(e) => act('department', { action: 'department', department: e.currentTarget.value })}>
                  <s-option value="">Unsorted</s-option>
                  {data.departments.map((d) => <s-option key={d.name} value={d.name}>{d.name}</s-option>)}
                </s-select>
                <s-select label="Owner" value={t.ownerId ?? ''} disabled={!verified || busy === 'owner' || undefined} onChange={(e) => act('owner', { action: 'owner', staffId: e.currentTarget.value })}>
                  <s-option value="">Nobody</s-option>
                  {data.staff.map((s) => <s-option key={s.staffId} value={s.staffId}>{s.name}</s-option>)}
                </s-select>
                <div><LegacyButton tone="navy" onClick={() => act('take', { action: 'take' })} loading={busy === 'take' || undefined} disabled={!verified || undefined}>Take it</LegacyButton></div>
              </s-stack>
            </s-section>
            <s-section heading="Orders">
              <s-stack gap="base">
                {data.orders.length === 0 && <s-text color="subdued">No order is linked yet.</s-text>}
                {data.orders.map((o) => (
                  <div key={o.orderId} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
                    <span><s-link href={orderPath(o.orderId, o.orderShop)}>{o.orderName}</s-link> <span style={{ color: '#52606d', fontSize: 12 }}>{o.matchedBy === 'number' ? 'found in the email' : o.matchedBy === 'email' ? 'same email address' : 'added by hand'}</span></span>
                    <LegacyButton tone="grey" onClick={() => act(`un-${o.orderId}`, { action: 'unlink', orderId: o.orderId })} loading={busy === `un-${o.orderId}` || undefined} disabled={!verified || undefined}>Remove</LegacyButton>
                  </div>
                ))}
                <s-text-field label="Link an order" placeholder="Order number, for example UD3304 or 1052" value={orderName} onInput={(e) => setOrderName(e.currentTarget.value)} />
                <div><LegacyButton tone="navy" onClick={() => act('link', { action: 'link', orderName }, () => setOrderName(''))} loading={busy === 'link' || undefined} disabled={!verified || !orderName.trim() || undefined}>Link order</LegacyButton></div>
              </s-stack>
            </s-section>
            {!t.mergedInto && (
              <s-section heading="Merge">
                <s-stack gap="base">
                  <s-text color="subdued">The same customer wrote twice? Move this ticket's messages and orders into another ticket. This one is then closed and hidden from the lists.</s-text>
                  <s-text-field label="Merge into ticket number" placeholder="For example 12" value={mergeInto} onInput={(e) => setMergeInto(e.currentTarget.value)} />
                  <div><LegacyButton tone="navy" onClick={() => act('merge', { action: 'merge', into: mergeInto }, () => { window.location.href = `/support`; })} loading={busy === 'merge' || undefined} disabled={!verified || !mergeInto.trim() || undefined}>Merge</LegacyButton></div>
                </s-stack>
              </s-section>
            )}
            <s-section heading="History">
              <s-stack gap="small">
                {data.events.map((e) => (
                  <div key={e.id} style={{ fontSize: 13 }}>
                    <strong>{KIND[e.kind] ?? e.kind}</strong>{e.detail ? `: ${e.detail}` : ''}<div style={{ color: '#52606d' }}>{e.actorName}, {when(e.at)}</div>
                  </div>
                ))}
              </s-stack>
            </s-section>
          </div>
        </div>
      )}
    </s-page>
  );
}
