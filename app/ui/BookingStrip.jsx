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
          <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" style={{ marginRight: 4 }}><path fill="#d9302c" d="M1 6h14v10H1zM15 9h4l3 3v4h-7z" /><circle cx="6" cy="18" r="2" fill="#d9302c" /><circle cx="18" cy="18" r="2" fill="#d9302c" /></svg>
          {s.date && <span>{s.date}</span>}
          {s.van && <span style={{ ...BADGE, background: '#3b3029' }}>{s.van}</span>}
          {s.drop && <span style={{ ...BADGE, background: '#c62fb0' }}>{s.drop}</span>}
          {s.driver && <span style={{ ...BADGE, background: '#6b6b6b' }}>{s.driver}</span>}
        </>
      )}
      {s.confirmed && (
        <>
          <span title="Customer confirmed the delivery" style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 20, height: 20, borderRadius: '50%', background: '#3aa657', color: '#fff', fontSize: 12, fontWeight: 700, margin: '0 4px 0 8px' }}>C</span>
          <span>{s.confirmed.date}</span>
        </>
      )}
    </span>
  );
}
