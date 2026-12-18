import { useCallback, useEffect, useState } from 'react';
import { assignedBlocks } from './assignedStock';
import { loadOrderStock, removeAllocation } from './stockAllocation';

const CSS = `
.cfs-assigned { background: #ffdfec; border-radius: 4px; padding: 14px 16px; color: #c4123f; font-weight: 700; font-size: 14px; line-height: 1.5; }
.cfs-assigned-x { background: none; border: 0; color: #c4123f; cursor: pointer; font-size: 13px; padding: 0 6px 0 0; }
.cfs-assigned-ask { font-weight: 600; font-size: 12px; margin-top: 4px; }
.cfs-assigned-btn { border: 1px solid #c4123f; background: #fff; color: #c4123f; border-radius: 3px; padding: 1px 10px; cursor: pointer; font-weight: 700; }
.cfs-assigned div:first-child { font-size: 15px; }
`;

// Like the legacy page: shown whenever any container or free stock has been given to the order (no status rule).
export default function AssignedStockBox({ id, verified }) {
  const [stock, setStock] = useState(null); // { free, container }
  const [failed, setFailed] = useState(false);
  const [asking, setAsking] = useState(null); // allocation id waiting for Yes / No
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    const [free, container] = await Promise.all([loadOrderStock(id, fetch, 'free'), loadOrderStock(id, fetch, 'container')]);
    if (!free.ok && !container.ok) { setFailed(true); return; }
    setFailed(false);
    setStock({ free: free.ok ? free.data.allocations : [], container: container.ok ? container.data.allocations : [], cancelled: container.ok ? container.data.cancelled ?? [] : [] });
  }, [id]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    window.addEventListener('cfs-stock-changed', load);
    return () => window.removeEventListener('cfs-stock-changed', load);
  }, [load]);

  async function remove(allocationId) {
    setBusy(allocationId);
    setError(null);
    const res = await removeAllocation(id, allocationId, fetch, 'free'); // reloads this box through the cfs-stock-changed event
    setBusy(null);
    setAsking(null);
    if (!res.ok) setError(res.message);
  }

  const blocks = stock ? assignedBlocks(stock.free, stock.container, stock.cancelled) : [];
  if (blocks.length === 0 && !failed) return null;
  return (
    <s-section heading="Assigned By Container / Freestock">
      <style>{CSS}</style>
      {failed && <s-banner tone="warning">The stock details could not be loaded.</s-banner>}
      {error && <s-banner tone="critical" dismissible onDismiss={() => setError(null)}>{error}</s-banner>}
      {blocks.length > 0 && (
        <div className="cfs-assigned">
          {blocks.map((b, i) => (
            <div key={b.key} style={{ marginBottom: 10, ...(b.struck ? { textDecoration: 'line-through', opacity: 0.7 } : null) }}>
              {b.source === 'free' && blocks[i - 1]?.source !== 'free' && <div style={{ fontWeight: 400, overflow: 'hidden', whiteSpace: 'nowrap' }}>====================================</div>}
              {b.text.map((t, k) => (
                <div key={k} style={k > 0 && b.source === 'free' ? { fontWeight: 400, fontSize: 12 } : undefined}>
                  {k === 0 && b.source === 'free' && verified && (
                    <button type="button" className="cfs-assigned-x" title="Take this stock back" aria-label="Take this free stock back" disabled={busy !== null} onClick={() => setAsking(b.id)}>✖</button>
                  )}
                  {t}
                </div>
              ))}
              {asking === b.id && (
                <div className="cfs-assigned-ask">
                  Take this back into free stock?{' '}
                  <button type="button" className="cfs-assigned-btn" disabled={busy !== null} onClick={() => remove(b.id)}>{busy === b.id ? 'Taking back…' : 'Yes'}</button>{' '}
                  <button type="button" className="cfs-assigned-btn" disabled={busy !== null} onClick={() => setAsking(null)}>No</button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </s-section>
  );
}
