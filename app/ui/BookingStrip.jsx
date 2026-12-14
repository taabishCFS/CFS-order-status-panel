import { bookingStrip } from './bookingStrip';

const BADGE = { display: 'inline-block', padding: '1px 5px', margin: '0 4px', color: '#fff', fontSize: 13, lineHeight: '18px' };

// One small line under a product: how its delivery is booked (see bookingStrip.js).
export default function BookingStrip({ booking, stamp }) {
  const s = bookingStrip(booking, stamp);
  if (!s) return null;
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', flexWrap: 'wrap' }}>
      {s.kind === 'carrier' ? (
        <span style={{ ...BADGE, background: '#3b3029', marginLeft: 0 }}>{s.name}</span>
      ) : (
        <>
          <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true" style={{ marginRight: 4 }}><circle cx="16" cy="10" r="8" fill="#fff" stroke="#d9302c" strokeWidth="2" /><path d="M16 5v5l3.5 2" fill="none" stroke="#d9302c" strokeWidth="2" strokeLinecap="round" /><path fill="#d9302c" d="M1 15h10v8H1zM11 17h3.5l2.5 2.5V23h-6z" /><circle cx="5" cy="24" r="2.2" fill="#d9302c" stroke="#fff" strokeWidth="1" /><circle cx="14" cy="24" r="2.2" fill="#d9302c" stroke="#fff" strokeWidth="1" /></svg>
          {s.date && <span>{s.date}</span>}
          {s.van && <span style={{ ...BADGE, background: '#3b3029' }}>{s.van}</span>}
          {s.drop && <span style={{ ...BADGE, background: '#c62fb0' }}>{s.drop}</span>}
          {s.driver && <span style={{ ...BADGE, background: '#6b6b6b' }}>{s.driver}</span>}
        </>
      )}
      {s.emailed && <span style={{ ...BADGE, background: '#3aa657' }}>EMAILED: YES</span>}
      {s.requested && <span style={{ display: 'block', width: '100%', color: '#1a6fa8' }}>Customer Requested Date : {s.requested}</span>}
      {s.confirmed && (
        <>
          <span title="Customer confirmed the delivery" style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 20, height: 20, borderRadius: '50%', background: '#3aa657', color: '#fff', fontSize: 12, fontWeight: 700, margin: '0 4px 0 8px' }}>C</span>
          <span>{s.confirmed.date}</span>
        </>
      )}
    </span>
  );
}
