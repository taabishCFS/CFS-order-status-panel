import { useState } from 'react';
import { allocateStock, countGiven, mostToGive } from './stockAllocation';
import { stockButtonFor } from './assignedStock';

const CSS = `
.cfs-stk-row { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 8px; }
.cfs-stk-given { margin-top: 6px; font-weight: 700; color: #1e7b3a; font-size: 12px; }
.cfs-stk-btn { border: 0; border-radius: 4px; padding: 8px 14px; color: #fff; font-weight: 700; font-size: 12px; text-transform: uppercase; cursor: pointer; }
.cfs-stk-green { background: #1e7b3a; } .cfs-stk-red { background: #e0161b; }
.cfs-stk-back { position: fixed; inset: 0; background: rgba(20,24,30,.55); z-index: 9999; display: flex; align-items: flex-start; justify-content: center; padding: 60px 16px; overflow: auto; }
.cfs-stk-box { position: relative; background: #f7f7ff; border-radius: 10px; width: min(1000px, 100%); padding: 18px; box-shadow: 0 10px 40px rgba(0,0,0,.35); }
.cfs-stk-close { position: absolute; top: -14px; right: -14px; width: 30px; height: 30px; border-radius: 4px; border: 0; background: #3a3a3a; color: #fff; cursor: pointer; }
.cfs-stk-table { width: 100%; border-collapse: collapse; font-size: 13px; background: #fff; }
.cfs-stk-table th, .cfs-stk-table td { border: 1px solid #ccc; padding: 10px; text-align: center; }
.cfs-stk-go { margin-top: 14px; padding: 10px 22px; border: 1px solid #888; border-radius: 4px; background: #efefef; font-weight: 600; cursor: pointer; }
.cfs-stk-go[disabled] { opacity: .5; cursor: default; }
.cfs-stk-err { color: #b00020; margin-top: 10px; font-weight: 600; }
`;

// Which buttons a line gets now: { free, container } booleans.
export function stockButtonsWanted({ line, statusId, stock }) {
  const free = stock.free.options[line.id] ?? [];
  const container = stock.container.options[line.id] ?? [];
  const which = stockButtonFor(statusId, free.length, container.length, countGiven(stock.free.allocations, line.id), countGiven(stock.container.allocations, line.id), (stock.container.containerBrands ?? ['humz', 'urban deco']).includes(String(line.vendor ?? '').trim().toLowerCase()));
  const covered = countGiven(stock.free.allocations, line.id) + countGiven(stock.container.allocations, line.id) >= line.quantity;
  return { free: which === 'free' && !covered, container: which === 'container' && !covered };
}

// The two legacy item buttons. Each opens a pop-up listing matching stock; staff tick rows, pick quantities and assign them to the order.
// `part="info"` is the "From container stock: 1 of 1" line under the product; `part="buttons"` is the red / green buttons and their pop-up,
// which the order page puts in a row of their own at the right of the table, like the old page.
export default function LineStockButtons({ id, orderName, line, statusId, stock, verified, part = 'info' }) {
  const [kind, setKind] = useState(null); // 'free' | 'container'
  const [ticked, setTicked] = useState({}); // optionId -> qty
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const free = stock.free.options[line.id] ?? [];
  const container = stock.container.options[line.id] ?? [];
  const { free: wantFree, container: wantContainer } = stockButtonsWanted({ line, statusId, stock });
  const anyGiven = countGiven(stock.free.allocations, line.id) + countGiven(stock.container.allocations, line.id) > 0;
  if (!wantFree && !wantContainer && !anyGiven) return null;

  const options = kind === 'container' ? container : free;
  const already = kind ? countGiven(stock[kind].allocations, line.id) : 0;
  const close = () => { setKind(null); setTicked({}); setError(null); };

  async function assign() {
    const picks = Object.entries(ticked).filter(([, q]) => Number(q) > 0);
    if (picks.length === 0) { setError('Tick an item and choose a quantity.'); return; }
    setBusy(true);
    setError(null);
    for (const [optionId, qty] of picks) {
      const res = await allocateStock(id, line.id, optionId, Number(qty), fetch, kind);
      if (!res.ok) { setBusy(false); setError(res.message); return; }
    }
    setBusy(false);
    close();
  }

  return (
    <>
      <style>{CSS}</style>
      {part === 'info' && (countGiven(stock.free.allocations, line.id) > 0 || countGiven(stock.container.allocations, line.id) > 0) && (
        <div className="cfs-stk-given">{countGiven(stock.container.allocations, line.id) > 0 ? `From container stock: ${countGiven(stock.container.allocations, line.id)} of ${line.quantity}` : `From free stock: ${countGiven(stock.free.allocations, line.id)} of ${line.quantity}`}</div>
      )}
      {part === 'buttons' && <div className="cfs-stk-row" style={{ justifyContent: 'flex-end', flexWrap: 'nowrap', whiteSpace: 'nowrap', marginTop: 0 }}>
        {wantFree && <button type="button" className="cfs-stk-btn cfs-stk-green" onClick={() => setKind('free')}>Free stock listed item</button>}
        {wantContainer && <button type="button" className="cfs-stk-btn cfs-stk-red" onClick={() => setKind('container')}>Allocate from container</button>}
      </div>}
      {part === 'buttons' && kind && (
        <div className="cfs-stk-back" onClick={close}>
          <div className="cfs-stk-box" role="dialog" aria-label={kind === 'container' ? 'Allocate from container' : 'Free stock'} onClick={(e) => e.stopPropagation()}>
            <button type="button" className="cfs-stk-close" aria-label="Close" onClick={close}>✖</button>
            <p><b>{orderName}</b> · {line.title} · code {line.sku || '—'} · ordered {line.quantity}{already ? ` · already given ${already}` : ''}</p>
            <table className="cfs-stk-table">
              <thead><tr><th></th><th>{kind === 'container' ? 'Vendor' : 'Vendor/Supplier'}</th>{kind === 'container' && <th>Container No</th>}<th>Item</th><th>Code</th><th>WHS Code</th><th>Available Qty.</th></tr></thead>
              <tbody>
                {options.map((o) => {
                  const most = mostToGive(o, line.quantity, already);
                  const on = ticked[o.id] !== undefined;
                  return (
                    <tr key={o.id}>
                      <td><input type="checkbox" aria-label={`Use ${o.warehouseCode}`} disabled={most < 1} checked={on} onChange={(e) => setTicked((t) => { const { [o.id]: _x, ...rest } = t; return e.target.checked ? { ...rest, [o.id]: '1' } : rest; })} /></td>
                      <td>{o.brand}</td>
                      {kind === 'container' && <td>Container : {o.containerNo}{o.expectedDate ? ` (${o.expectedDate})` : ''}</td>}
                      <td>{o.productName}</td><td>{o.productCode}</td><td>{o.warehouseCode}</td>
                      <td>
                        <select value={ticked[o.id] ?? ''} disabled={most < 1} onChange={(e) => setTicked((t) => (e.target.value ? { ...t, [o.id]: e.target.value } : (({ [o.id]: _x, ...rest }) => rest)(t)))}>
                          <option value="">--Qty--</option>
                          {Array.from({ length: most }, (_, i) => <option key={i + 1} value={String(i + 1)}>{i + 1}</option>)}
                        </select>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!verified && <div className="cfs-stk-err">Giving out stock needs a verified Shopify staff sign-in.</div>}
            {error && <div className="cfs-stk-err">{error}</div>}
            <div style={{ textAlign: 'center' }}>
              <button type="button" className="cfs-stk-go" disabled={!verified || busy} onClick={assign}>{busy ? 'Assigning…' : `Assign Item To : ${orderName}`}</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
