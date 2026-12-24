import { useCallback, useEffect, useState } from 'react';
import LegacyButton from './LegacyButton.jsx';
import { orderPath } from './orderLink';
import { useStaff } from './useStaff';
import ReplacementOrderForm from './ReplacementOrderForm.jsx';
import SupplierTicketForm from './SupplierTicketForm.jsx';
import { StatusBadge } from './SupportTicketsPage.jsx';
import { STATUS_LABEL, changeTicket, sendTicketReply, loadTicket, when } from './support';

const KIND = { created: 'Created', assigned: 'Owner', status: 'Status', department: 'Query type', note: 'Note added', linked: 'Order linked', unlinked: 'Order unlinked', reopened: 'Reopened', merged: 'Merged', priority: 'Priority', supplier: 'Supplier ticket', opened: 'Opened' };
const PIPELINE = ['new', 'open', 'pending', 'resolved', 'closed'];
const LABEL = { color: '#52606d', fontSize: 13 };
const FIELD = { display: 'grid', gridTemplateColumns: '130px minmax(0, 1fr)', gap: 10, alignItems: 'center', padding: '6px 0', fontSize: 14 };
const Field = ({ label, children }) => <div style={FIELD}><span style={LABEL}>{label}</span><span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{children}</span></div>;

// One ticket, laid out like the old help desk: the ticket's details on the left, the conversation on the right.
export default function SupportTicketPage({ id }) {
  const staff = useStaff();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(null);
  const [note, setNote] = useState('');
  const [reply, setReply] = useState('');
  const [orderName, setOrderName] = useState('');
  const [mergeInto, setMergeInto] = useState('');
  const [tab, setTab] = useState('replies');
  const [supplierOpen, setSupplierOpen] = useState(false);
  const [replaceOpen, setReplaceOpen] = useState(false);
  const [replaceOrder, setReplaceOrder] = useState('');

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

  async function sendReply() {
    setBusy('reply');
    setNotice(null);
    const res = await sendTicketReply(id, reply);
    setBusy(null);
    if (!res.ok) { setNotice({ tone: 'critical', text: res.message }); return; }
    setReply('');
    setNotice({ tone: 'success', text: 'Reply sent. The ticket is now Pending.' });
    await load();
  }

  const t = data?.ticket;
  const verified = Boolean(staff);
  const replies = data ? data.messages.filter((m) => m.direction !== 'note') : [];
  return (
    <s-page inlineSize="large" heading={t ? `Ticket #${t.number}` : 'Ticket'}>
      {error && <s-banner tone="critical" heading="Could not load the ticket">{error}</s-banner>}
      {notice && <s-banner tone={notice.tone} dismissible onDismiss={() => setNotice(null)}>{notice.text}</s-banner>}
      {!verified && staff !== undefined && <s-banner tone="warning">Shopify did not say who is signed in, so changes are switched off.</s-banner>}
      {t?.mergedInto && <s-banner tone="info">This ticket was merged into <s-link href={`/support/${t.mergedInto.id}`}>ticket #{t.mergedInto.number}</s-link>. Its messages are there now.</s-banner>}
      {t?.overdue && <s-banner tone="critical">The customer has waited more than 24 hours for an answer.</s-banner>}
      {t && (
        <>
          <s-section>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <LegacyButton tone="navy" onClick={() => act('take', { action: 'take' })} loading={busy === 'take' || undefined} disabled={!verified || undefined}>Take it</LegacyButton>
                <LegacyButton tone="green" onClick={() => document.getElementById('reply-box')?.scrollIntoView({ behavior: 'smooth' })} disabled={!verified || undefined}>Reply</LegacyButton>
                {t.kind !== 'supplier' && <LegacyButton tone="grey" onClick={() => act('not', { action: 'notTicket' }, () => { window.location.href = '/support'; })} loading={busy === 'not' || undefined} disabled={!verified || undefined}>Not a ticket: block sender</LegacyButton>}
                {t.kind !== 'supplier' && <LegacyButton tone="navy" onClick={() => setSupplierOpen((v) => !v)} disabled={!verified || undefined}>Create supplier ticket</LegacyButton>}
                {t.kind !== 'supplier' && <LegacyButton tone="navy" onClick={() => { setReplaceOpen((v) => !v); setReplaceOrder(data.orders[0]?.orderId.split('/').pop() ?? ''); }} disabled={!verified || undefined}>Create replacement order</LegacyButton>}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap' }} role="group" aria-label="Status">
                {PIPELINE.map((s) => (
                  <button key={s} type="button" disabled={!verified || busy === 'status'} onClick={() => s !== t.status && act('status', { action: 'status', status: s })}
                    style={{ cursor: verified ? 'pointer' : 'default', border: '1px solid #c9ced6', borderLeft: s === 'new' ? '1px solid #c9ced6' : 'none', padding: '6px 14px', fontSize: 13, fontWeight: 600, color: t.status === s ? '#fff' : '#2f3b4a', background: t.status === s ? '#714b67' : '#fff' }}>
                    {STATUS_LABEL[s]}
                  </button>
                ))}
              </div>
            </div>
          </s-section>
          {replaceOpen && (
            <div style={{ display: 'grid', gap: 10 }}>
              {data.orders.length === 0 && <s-banner tone="warning">Link the order to this ticket first (Link an order, below), then create the replacement.</s-banner>}
              {data.orders.length > 1 && (
                <s-select label="Replace items of which order?" value={replaceOrder} onChange={(e) => setReplaceOrder(e.currentTarget.value)}>
                  {data.orders.map((o) => <s-option key={o.orderId} value={o.orderId.split('/').pop()}>{o.orderName}</s-option>)}
                </s-select>
              )}
              {replaceOrder && <ReplacementOrderForm key={replaceOrder} orderNumber={replaceOrder} ticketId={id} verified={verified} onCancel={() => setReplaceOpen(false)} onCreated={(r) => { setReplaceOpen(false); setNotice({ tone: r.warnings.length ? 'warning' : 'success', text: `Replacement order ${r.name} created with ${r.issues} Service Issue row${r.issues === 1 ? '' : 's'}.${r.warnings.map((w) => ` ${w}`).join('')}` }); load(); }} />}
            </div>
          )}
          {supplierOpen && <SupplierTicketForm ticketId={id} verified={verified} onCancel={() => setSupplierOpen(false)} onCreated={(r) => { setSupplierOpen(false); setNotice({ tone: r.sent ? 'success' : 'warning', text: r.sent ? `Supplier ticket #${r.number} created and the email queued.` : `Supplier ticket #${r.number} created. Email is off, so nothing was sent.` }); load(); }} />}
          {t.kind === 'supplier' && data.related.parent && <s-banner tone="info">Supplier ticket raised from <s-link href={`/support/${data.related.parent.id}`}>ticket #{data.related.parent.number}</s-link>. The supplier's replies appear in the conversation once the mailbox is connected.</s-banner>}
          {data.related.suppliers.length > 0 && (
            <s-section heading="Supplier tickets">
              {data.related.suppliers.map((c) => <div key={c.id} style={{ fontSize: 14 }}><s-link href={`/support/${c.id}`}>#{c.number} {c.subject}</s-link> <StatusBadge status={c.status} /> {c.brand}</div>)}
            </s-section>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 380px), 1fr))', gap: 16, alignItems: 'start' }}>
            <div style={{ display: 'grid', gap: 16, minWidth: 0 }}>
              <s-section heading={t.subject}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', columnGap: 28 }}>
                  <div>
                    <Field label="Ticket"><strong>#{t.number}</strong> <StatusBadge status={t.status} /></Field>
                    <Field label="Customer">{t.customerName || '-'}</Field>
                    <Field label="Email">{t.customerEmail}</Field>
                    <Field label="Date">{when(t.createdAt)}</Field>
                    <Field label="Orders">
                      {data.orders.length === 0 ? <span style={LABEL}>None linked yet</span> : data.orders.map((o) => (
                        <span key={o.orderId} style={{ display: 'inline-flex', gap: 4, alignItems: 'center', marginRight: 10 }}>
                          <s-link href={orderPath(o.orderId, o.orderShop)}>{o.orderName}</s-link>
                          <button type="button" title="Remove this link" aria-label={`Unlink ${o.orderName}`} disabled={!verified} onClick={() => act(`un-${o.orderId}`, { action: 'unlink', orderId: o.orderId })} style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#98a2b3' }}>×</button>
                        </span>
                      ))}
                    </Field>
                    <Field label="Brands">{t.brands.length ? t.brands.join(', ') : <span style={LABEL}>from the linked orders</span>}</Field>
                  </div>
                  <div>
                    <Field label="Query type">
                      <s-select label="Query type" labelAccessibilityVisibility="exclusive" value={t.department ?? ''} disabled={!verified || busy === 'department' || undefined} onChange={(e) => act('department', { action: 'department', department: e.currentTarget.value })}>
                        <s-option value="">Unsorted</s-option>
                        {data.departments.map((d) => <s-option key={d.name} value={d.name}>{d.name}</s-option>)}
                      </s-select>
                    </Field>
                    <Field label="Mailbox">{t.mailbox ? `${t.mailbox.name} (${t.mailbox.address})` : '-'}{t.queue === 'sales' ? ' · sales' : ''}</Field>
                    <Field label="Assigned to">
                      <s-select label="Assigned to" labelAccessibilityVisibility="exclusive" value={t.ownerId ?? ''} disabled={!verified || busy === 'owner' || undefined} onChange={(e) => act('owner', { action: 'owner', staffId: e.currentTarget.value })}>
                        <s-option value="">Nobody</s-option>
                        {data.staff.map((s) => <s-option key={s.staffId} value={s.staffId}>{s.name}</s-option>)}
                      </s-select>
                      {t.ownerId && <div style={{ ...LABEL, fontSize: 12 }}>{t.assignedBy === 'manual' ? 'Assigned by hand' : 'Assigned automatically'}</div>}
                    </Field>
                    <Field label="Priority">
                      <label style={{ marginRight: 14 }}><input type="radio" name="priority" checked={t.priority === 'normal'} disabled={!verified} onChange={() => act('priority', { action: 'priority', priority: 'normal' })} /> Normal</label>
                      <label><input type="radio" name="priority" checked={t.priority === 'high'} disabled={!verified} onChange={() => act('priority', { action: 'priority', priority: 'high' })} /> High</label>
                    </Field>
                    <Field label="Link an order">
                      <div style={{ display: 'flex', gap: 8 }}>
                        <div style={{ flex: '1 1 auto', minWidth: 0 }}><s-text-field label="Link an order" labelAccessibilityVisibility="exclusive" placeholder="UD3304 or 1052" value={orderName} onInput={(e) => setOrderName(e.currentTarget.value)} /></div>
                        <div style={{ flex: 'none', whiteSpace: 'nowrap' }}><LegacyButton tone="navy" onClick={() => act('link', { action: 'link', orderName }, () => setOrderName(''))} loading={busy === 'link' || undefined} disabled={!verified || !orderName.trim() || undefined}>Link</LegacyButton></div>
                      </div>
                    </Field>
                  </div>
                </div>
              </s-section>
              <s-section>
                <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
                  {[['replies', 'Ticket replies'], ['history', 'Open history']].map(([k, label]) => (
                    <button key={k} type="button" onClick={() => setTab(k)} style={{ cursor: 'pointer', border: '1px solid #c9ced6', borderRadius: 6, padding: '5px 12px', fontSize: 13, fontWeight: 600, color: tab === k ? '#fff' : '#2f3b4a', background: tab === k ? '#2f4560' : '#fff' }}>{label}</button>
                  ))}
                </div>
                {tab === 'replies' && (replies.length === 0 ? <s-text color="subdued">No messages yet.</s-text> : (
                  <div style={{ display: 'grid', gap: 6 }}>
                    {replies.map((m) => (
                      <div key={m.id} style={{ display: 'grid', gridTemplateColumns: '130px 1fr', gap: 10, fontSize: 13, borderTop: '1px solid #ececec', paddingTop: 6 }}>
                        <span style={LABEL}>{when(m.sentAt)}</span>
                        <span style={{ overflowWrap: 'anywhere' }}><strong>{m.direction === 'in' ? 'Customer' : m.authorName || 'Team'}:</strong> {m.bodyText.slice(0, 160)}{m.bodyText.length > 160 ? '…' : ''}</span>
                      </div>
                    ))}
                  </div>
                ))}
                {tab === 'history' && (
                  <div style={{ display: 'grid', gap: 6 }}>
                    {data.events.map((e) => (
                      <div key={e.id} style={{ fontSize: 13 }}><strong>{KIND[e.kind] ?? e.kind}</strong>{e.detail ? `: ${e.detail}` : ''}<div style={LABEL}>{e.actorName}, {when(e.at)}</div></div>
                    ))}
                  </div>
                )}
              </s-section>
              {!t.mergedInto && (
                <s-section heading="Merge">
                  <s-stack gap="base">
                    <s-text color="subdued">The same customer wrote twice? Move this ticket's messages and orders into another ticket. This one is then closed and hidden from the lists.</s-text>
                    <s-text-field label="Merge into ticket number" placeholder="For example 12" value={mergeInto} onInput={(e) => setMergeInto(e.currentTarget.value)} />
                    <div><LegacyButton tone="navy" onClick={() => act('merge', { action: 'merge', into: mergeInto }, () => { window.location.href = '/support'; })} loading={busy === 'merge' || undefined} disabled={!verified || !mergeInto.trim() || undefined}>Merge</LegacyButton></div>
                  </s-stack>
                </s-section>
              )}
            </div>
            <div style={{ minWidth: 0 }}>
              {data.photos?.length > 0 && (
                <s-section heading={`Photos (${data.photos.length})`}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                    {data.photos.map((p) => (p.url
                      ? <s-link key={p.id} href={p.url} target="_blank"><s-thumbnail src={p.url} alt={p.filename || 'Ticket photo'} size="large" /></s-link>
                      : <s-text key={p.id} color="subdued">{p.filename || 'Photo'}: still processing at Shopify, reload in a minute</s-text>))}
                  </div>
                </s-section>
              )}
              <s-section heading="Conversation">
                <s-stack gap="base">
                  {data.messages.map((m) => (
                    <div key={m.id} style={{ border: '1px solid #dcdcdc', borderLeft: `4px solid ${m.direction === 'in' ? '#175cd3' : m.direction === 'out' ? '#067647' : '#b54708'}`, borderRadius: 6, padding: '10px 14px', background: m.direction === 'note' ? '#fffaeb' : '#fff' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 13, color: '#52606d', flexWrap: 'wrap' }}>
                        <strong style={{ color: '#1c2430' }}>{m.direction === 'in' ? (m.authorName || m.fromAddr || 'Customer') : m.direction === 'out' ? `Reply by ${m.authorName || 'the team'}` : `Internal note by ${m.authorName || 'staff'}`}</strong>
                        <span>{when(m.sentAt)}</span>
                      </div>
                      <div style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', marginTop: 6, fontSize: 14 }}>{m.bodyText}</div>
                    </div>
                  ))}
                  <div id="reply-box" style={{ display: 'grid', gap: 8, border: '1px solid #c9ced6', borderRadius: 8, padding: 12 }}>
                    <s-text-area label={`Reply to ${t.customerName || t.customerEmail}`} rows="6" value={reply} onInput={(e) => setReply(e.currentTarget.value)} />
                    <s-text color="subdued">Sent from {t.mailbox?.address ?? 'the ticket mailbox'} in the same email thread, with "Kind regards" and your first name, then the Customer Service Team signature. Nothing goes out while email is off or in test mode (test mode: only to the test list).</s-text>
                    <div><LegacyButton tone="navy" onClick={sendReply} loading={busy === 'reply' || undefined} disabled={!verified || !reply.trim() || undefined}>Send reply</LegacyButton></div>
                  </div>
                  <s-text color="subdued">Only the team sees a note.</s-text>
                  <s-text-area label="Log note" rows="3" value={note} onInput={(e) => setNote(e.currentTarget.value)} />
                  <div><LegacyButton tone="navy" onClick={() => act('note', { action: 'note', text: note }, () => setNote(''))} loading={busy === 'note' || undefined} disabled={!verified || !note.trim() || undefined}>Log note</LegacyButton></div>
                </s-stack>
              </s-section>
            </div>
          </div>
        </>
      )}
    </s-page>
  );
}
