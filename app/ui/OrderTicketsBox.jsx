import { useCallback, useEffect, useState } from 'react';
import LegacyButton from './LegacyButton.jsx';
import ReplacementOrderForm from './ReplacementOrderForm.jsx';
import SupplierTicketForm from './SupplierTicketForm.jsx';
import ReplyBox from './ReplyBox.jsx';
import TicketTopicPhotos, { needsPhotos } from './TicketTopicPhotos.jsx';
import { uploadPhotos } from './ticketPhotos';
import { StatusBadge } from './SupportTicketsPage.jsx';
import { useStaff } from './useStaff';
import { changeTicket, createTicket, loadOrderTickets, loadSupportSettings, when } from './support';

const KIND = { in: '#175cd3', out: '#067647', note: '#b54708' };

// The support tickets about this order, with their conversation, at the end of the order page so any staff member can read the whole history.
// The "Create a ticket" button and form: a ticket for a call or a message that did not arrive by email, linked to this order.
function NewTicket({ orderName, email, customerName, onCreated }) {
  const staff = useStaff();
  const [open, setOpen] = useState(false);
  const [mailboxes, setMailboxes] = useState([]);
  const [form, setForm] = useState({ mailboxId: '', customerEmail: email ?? '', customerName: customerName ?? '', subject: `Order ${orderName}`, bodyText: '', topic: '' });
  const [photos, setPhotos] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  useEffect(() => { if (open && mailboxes.length === 0) loadSupportSettings().then((r) => { if (r.ok) setMailboxes(r.data.mailboxes.filter((m) => m.active)); }); }, [open, mailboxes.length]);
  useEffect(() => { setForm((f) => ({ ...f, customerEmail: f.customerEmail || email || '', customerName: f.customerName || customerName || '' })); }, [email, customerName]);

  async function save() {
    setError(null);
    // Say what is missing instead of leaving the button greyed out.
    if (!form.mailboxId) { setError('Choose a mailbox.'); return; }
    if (!form.bodyText.trim()) { setError('Write what the customer said.'); return; }
    if (!form.topic) { setError('Choose what the ticket is about.'); return; }
    if (needsPhotos(form.topic) && photos.length === 0) { setError('Add at least one photo: this kind of ticket needs one.'); return; }
    setBusy(true);
    const up = await uploadPhotos(photos, '/api/support-tickets');
    if (!up.ok) { setBusy(false); setError(up.message); return; }
    const made = await createTicket({ ...form, photos: up.photos });
    if (!made.ok) { setBusy(false); setError(made.message); return; }
    const linked = await changeTicket(made.body.ticketId, { action: 'link', orderName });
    setBusy(false);
    if (!linked.ok) { setError(`The ticket was created but could not be linked to this order: ${linked.message}`); return; }
    setOpen(false);
    setPhotos([]);
    setForm((f) => ({ ...f, bodyText: '', topic: '' }));
    onCreated();
  }

  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <div><LegacyButton tone="green" onClick={() => setOpen((v) => !v)} disabled={!staff || undefined}>{open ? 'Cancel' : 'Create a ticket'}</LegacyButton></div>
      {open && (
        <div style={{ border: '1px solid #dcdcdc', borderRadius: 8, padding: 14, display: 'grid', gap: 12 }}>
          <s-text color="subdued">The ticket is linked to order {orderName}. Use it for a phone call or anything that did not arrive by email.</s-text>
          <s-select label="Mailbox" value={form.mailboxId} onChange={(e) => { const v = e.currentTarget.value; setForm((f) => ({ ...f, mailboxId: v })); }}>
            <s-option value="">Choose a mailbox</s-option>
            {mailboxes.map((m) => <s-option key={m.id} value={m.id}>{m.name} ({m.address})</s-option>)}
          </s-select>
          <s-text-field label="Customer email" value={form.customerEmail} onInput={(e) => { const v = e.currentTarget.value; setForm((f) => ({ ...f, customerEmail: v })); }} />
          <s-text-field label="Customer name" value={form.customerName} onInput={(e) => { const v = e.currentTarget.value; setForm((f) => ({ ...f, customerName: v })); }} />
          <s-text-field label="Subject" value={form.subject} onInput={(e) => { const v = e.currentTarget.value; setForm((f) => ({ ...f, subject: v })); }} />
          <s-text-area label="What they said" rows="4" value={form.bodyText} onInput={(e) => { const v = e.currentTarget.value; setForm((f) => ({ ...f, bodyText: v })); }} />
          <TicketTopicPhotos topic={form.topic} onTopic={(topic) => setForm((f) => ({ ...f, topic }))} files={photos} onFiles={setPhotos} />
          {error && <s-banner tone="critical">{error}</s-banner>}
          <div><LegacyButton tone="navy" onClick={save} loading={busy || undefined} disabled={busy || undefined}>Save ticket</LegacyButton></div>
        </div>
      )}
    </div>
  );
}

// The support tickets about this order, with their conversation, at the end of the order page so any staff member can read the whole history.
export default function OrderTicketsBox({ id, orderName, email, customerName }) {
  const staff = useStaff();
  const [replacing, setReplacing] = useState(false);
  const [made, setMade] = useState(null);
  const [supplierFor, setSupplierFor] = useState(null);
  const [replyFor, setReplyFor] = useState(null);
  const [tickets, setTickets] = useState(null);
  const [failed, setFailed] = useState(null);
  const load = useCallback(() => loadOrderTickets(id).then((r) => { if (r.ok) { setTickets(r.data.tickets); setFailed(null); } else setFailed(r.message); }), [id]);
  useEffect(() => { load(); }, [load]);
  const add = (
    <div style={{ display: 'grid', gap: 10 }}>
      <div style={{ display: 'grid', gap: 10 }}>
        <NewTicket orderName={orderName} email={email} customerName={customerName} onCreated={load} />
        <div><LegacyButton tone="navy" onClick={() => setReplacing((v) => !v)} disabled={!staff || undefined}>{replacing ? 'Cancel replacement' : 'Create replacement order'}</LegacyButton></div>
      </div>
      {made && <s-banner tone={made.warnings.length ? 'warning' : 'success'} dismissible onDismiss={() => setMade(null)}>Replacement order {made.name} created with {made.issues} Service Issue row{made.issues === 1 ? '' : 's'}{made.supplierEmails ? ` and the supplier order form emailed` : ''}.{made.warnings.map((w) => ` ${w}`).join('')}</s-banner>}
      {replacing && <ReplacementOrderForm orderNumber={id} verified={Boolean(staff)} onCancel={() => setReplacing(false)} onCreated={(r) => { setReplacing(false); setMade(r); load(); }} />}
    </div>
  );
  if (failed) return <s-section heading="Support tickets"><s-banner tone="warning">Could not load the support tickets: {failed}</s-banner></s-section>;
  if (tickets === null) return <s-section heading="Support tickets"><s-text color="subdued">Loading...</s-text></s-section>;
  if (tickets.length === 0) return <s-section heading="Support tickets (0)"><s-stack gap="base"><s-text color="subdued">No support tickets about this order yet.</s-text>{add}</s-stack></s-section>;
  return (
    <s-section heading={`Support tickets (${tickets.length})`}>
      <s-stack gap="base">
        {tickets.map((t) => (
          <div key={t.id} style={{ border: '1px solid #dcdcdc', borderRadius: 8, padding: 12, display: 'grid', gap: 8 }}>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <s-link href={`/support/${t.id}`}><strong>#{t.number} {t.subject}</strong></s-link>
              {t.kind === 'supplier' && <span style={{ fontSize: 12, fontWeight: 700, color: '#714b67' }}>SUPPLIER</span>}
              <StatusBadge status={t.status} />
              {t.priority === 'high' && <span style={{ color: '#b42318', fontSize: 12, fontWeight: 700 }}>HIGH</span>}
              {t.overdue && <span style={{ color: '#b42318', fontSize: 12, fontWeight: 700 }}>Over 24 h</span>}
              <span style={{ color: '#52606d', fontSize: 13 }}>{t.department ?? 'Unsorted'}{t.ownerName ? ` · ${t.ownerName}` : ''}</span>
            </div>
            {t.messages.map((m) => (
              <div key={m.id} style={{ borderLeft: `4px solid ${KIND[m.direction] ?? '#98a2b3'}`, padding: '4px 10px', background: m.direction === 'note' ? '#fffaeb' : '#fff', fontSize: 13 }}>
                <div style={{ color: '#52606d' }}><strong style={{ color: '#1c2430' }}>{m.direction === 'in' ? (m.authorName || m.fromAddr || 'Customer') : m.direction === 'out' ? `Reply by ${m.authorName || 'the team'}` : `Note by ${m.authorName || 'staff'}`}</strong> · {when(m.sentAt)}</div>
                <div style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{m.bodyText}</div>
              </div>
            ))}
            <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
              <s-link href={`/support/${t.id}`}>Open the ticket to answer it</s-link>
              <LegacyButton tone="green" onClick={() => setReplyFor(replyFor === t.id ? null : t.id)} disabled={!staff || t.status === 'closed' || undefined}>{replyFor === t.id ? 'Close reply' : 'Reply'}</LegacyButton>
              {t.kind !== 'supplier' && <LegacyButton tone="navy" onClick={() => setSupplierFor(supplierFor === t.id ? null : t.id)} disabled={!staff || undefined}>Create supplier ticket</LegacyButton>}
            </div>
            {replyFor === t.id && <ReplyBox ticketId={t.id} customerName={t.customerName} customerEmail={t.customerEmail} orderName={orderName} mailbox={t.mailbox} verified={Boolean(staff)} onSent={async () => { setReplyFor(null); await load(); }} />}
            {supplierFor === t.id && <SupplierTicketForm ticketId={t.id} verified={Boolean(staff)} onCancel={() => setSupplierFor(null)} onCreated={() => { setSupplierFor(null); load(); }} />}
          </div>
        ))}
        {add}
      </s-stack>
    </s-section>
  );
}
