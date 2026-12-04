import { useState } from 'react';
import { pillColour, statusRows } from './statusHistory';

const CSS = `
.cfs-hist-link { background: none; border: 0; padding: 0; color: #1f4f8f; text-decoration: underline; cursor: pointer; font: inherit; }
.cfs-hist-back { position: fixed; inset: 0; background: rgba(20,24,30,.55); z-index: 9999; display: flex; align-items: flex-start; justify-content: center; padding: 60px 16px; overflow: auto; }
.cfs-hist-box { position: relative; background: #fff; border-radius: 10px; width: min(1100px, 100%); padding: 14px; box-shadow: 0 10px 40px rgba(0,0,0,.35); }
.cfs-hist-close { position: absolute; top: -14px; right: -14px; width: 30px; height: 30px; border-radius: 4px; border: 0; background: #3a3a3a; color: #fff; font-size: 16px; cursor: pointer; }
.cfs-hist-table { width: 100%; border-collapse: collapse; font-size: 13px; }
.cfs-hist-table th { text-align: left; background: #e8eef6; padding: 12px 10px; }
.cfs-hist-table td { padding: 10px; border-bottom: 1px solid #eef1f5; vertical-align: top; }
.cfs-pill { display: inline-block; color: #fff; border-radius: 12px; padding: 3px 10px; font-weight: 600; font-size: 12px; white-space: nowrap; }
`;

const when = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : `${d.toLocaleDateString('en-CA')} ${d.toLocaleTimeString('en-GB')}`; };

// The "Order Status History" link under the status selector; opens the legacy-style table of status changes.
export default function StatusHistoryLink({ history, lines, canShowOlder, loadingOlder, onShowOlder }) {
  const [open, setOpen] = useState(false);
  const rows = statusRows(history, lines);
  return (
    <>
      <style>{CSS}</style>
      <button type="button" className="cfs-hist-link" onClick={() => setOpen(true)}>Order Status History</button>
      {open && (
        <div className="cfs-hist-back" onClick={() => setOpen(false)}>
          <div className="cfs-hist-box" role="dialog" aria-label="Order status history" onClick={(e) => e.stopPropagation()}>
            <button type="button" className="cfs-hist-close" aria-label="Close" onClick={() => setOpen(false)}>✖</button>
            <table className="cfs-hist-table">
              <thead><tr><th>Updated On</th><th>Code</th><th>Name</th><th>Qty.</th><th>Status</th><th>Operator</th></tr></thead>
              <tbody>
                {rows.length === 0 && <tr><td colSpan={6}>No status changes yet.</td></tr>}
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td>{when(r.at)}</td><td>{r.code}</td><td>{r.name}</td><td>{r.qty}</td>
                    <td><span className="cfs-pill" style={{ background: pillColour(r.statusId) }}>{r.status}</span></td>
                    <td>{r.operator}</td>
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
