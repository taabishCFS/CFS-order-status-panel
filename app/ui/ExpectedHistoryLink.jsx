import { useState } from 'react';
import { expectedHistoryRows } from './expectedHistory';

const when = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : `${d.toLocaleDateString('en-CA')} ${d.toLocaleTimeString('en-GB')}`; };

// The "Expected/Delivery History" link; opens the old table. It reuses the look of the Order Status History pop-up.
export default function ExpectedHistoryLink({ history, bookings, lines, canShowOlder, loadingOlder, onShowOlder }) {
  const [open, setOpen] = useState(false);
  const rows = open ? expectedHistoryRows(history, bookings, lines) : [];
  return (
    <>
      <button type="button" className="cfs-hist-link" onClick={() => setOpen(true)}>Expected/Delivery History</button>
      {open && (
        <div className="cfs-hist-back" onClick={() => setOpen(false)}>
          <div className="cfs-hist-box" role="dialog" aria-label="Expected and delivery history" onClick={(e) => e.stopPropagation()}>
            <button type="button" className="cfs-hist-close" aria-label="Close" onClick={() => setOpen(false)}>✖</button>
            <table className="cfs-hist-table">
              <thead><tr><th>Updated On</th><th>Code</th><th>Item</th><th>Expected Date</th><th>Delivery Date</th><th>Operator</th></tr></thead>
              <tbody>
                {rows.length === 0 && <tr><td colSpan={6}>No Updates Available..</td></tr>}
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td style={{ color: r.tone }}>{r.status}<br />{when(r.at)}</td><td>{r.code}</td><td>{r.item}</td><td>{r.expected}</td><td>{r.delivery}</td><td>{r.operator}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {canShowOlder && <div style={{ marginTop: 10 }}><s-button loading={loadingOlder || undefined} onClick={onShowOlder}>Load older history</s-button></div>}
          </div>
        </div>
      )}
    </>
  );
}
