import { useEffect, useState } from 'react';
import { StatusBadge } from './SupportTicketsPage.jsx';
import { loadOrderTickets, when } from './support';

const KIND = { in: '#175cd3', out: '#067647', note: '#b54708' };

// The support tickets about this order, with their conversation, at the end of the order page so any staff member can read the whole history.
export default function OrderTicketsBox({ id }) {
  const [tickets, setTickets] = useState(null);
  const [failed, setFailed] = useState(null);
  useEffect(() => {
    let live = true;
    loadOrderTickets(id).then((r) => { if (!live) return; if (r.ok) setTickets(r.data.tickets); else setFailed(r.message); });
    return () => { live = false; };
  }, [id]);
  if (failed) return <s-section heading="Support tickets"><s-banner tone="warning">Could not load the support tickets: {failed}</s-banner></s-section>;
  if (tickets === null) return <s-section heading="Support tickets"><s-text color="subdued">Loading...</s-text></s-section>;
  if (tickets.length === 0) return <s-section heading="Support tickets (0)"><s-text color="subdued">No support tickets about this order yet. Tickets appear here when a customer writes about it, or when staff link it to a ticket.</s-text></s-section>;
  return (
    <s-section heading={`Support tickets (${tickets.length})`}>
      <s-stack gap="base">
        {tickets.map((t) => (
          <div key={t.id} style={{ border: '1px solid #dcdcdc', borderRadius: 8, padding: 12, display: 'grid', gap: 8 }}>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <s-link href={`/support/${t.id}`}><strong>#{t.number} {t.subject}</strong></s-link>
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
            <div><s-link href={`/support/${t.id}`}>Open the ticket to answer it</s-link></div>
          </div>
        ))}
      </s-stack>
    </s-section>
  );
}
