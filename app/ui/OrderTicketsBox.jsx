import { useEffect, useState } from 'react';
import { StatusBadge } from './SupportTicketsPage.jsx';
import { loadOrderTickets } from './support';

// The support tickets about this order. Shows nothing when there are none.
export default function OrderTicketsBox({ id }) {
  const [tickets, setTickets] = useState([]);
  useEffect(() => {
    let live = true;
    loadOrderTickets(id).then((r) => { if (live && r.ok) setTickets(r.data.tickets); });
    return () => { live = false; };
  }, [id]);
  if (tickets.length === 0) return null;
  return (
    <s-section heading={`Support tickets (${tickets.length})`}>
      <s-stack gap="small">
        {tickets.map((t) => (
          <div key={t.id} style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <s-link href={`/support/${t.id}`}>#{t.number} {t.subject}</s-link>
            <StatusBadge status={t.status} />
            <span style={{ color: '#52606d', fontSize: 13 }}>{t.department ?? 'Unsorted'}{t.ownerName ? ` · ${t.ownerName}` : ''}</span>
          </div>
        ))}
      </s-stack>
    </s-section>
  );
}
