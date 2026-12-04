import { useCallback, useEffect, useState } from 'react';
import { assignedBlocks, isAllocatedStatus } from './assignedStock';
import { loadOrderStock } from './stockAllocation';

const CSS = `
.cfs-assigned { background: #ffdfec; border-radius: 4px; padding: 14px 16px; color: #c4123f; font-weight: 700; font-size: 14px; line-height: 1.5; }
.cfs-assigned + .cfs-assigned { margin-top: 10px; }
.cfs-assigned div:first-child { font-size: 15px; }
`;

// Shown only when an item's status is Allocated From Stock (or Allocated From Container Stock): says where the stock came from.
export default function AssignedStockBox({ id, state, lines }) {
  const lineStatus = Object.fromEntries(lines.map((l) => [l.id, state.lines[l.id]?.statusId]));
  const wanted = Object.values(lineStatus).some(isAllocatedStatus);
  const [stock, setStock] = useState(null); // { free, container }
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    const [free, container] = await Promise.all([loadOrderStock(id, fetch, 'free'), loadOrderStock(id, fetch, 'container')]);
    if (!free.ok && !container.ok) { setFailed(true); return; }
    setFailed(false);
    setStock({ free: free.ok ? free.data.allocations : [], container: container.ok ? container.data.allocations : [] });
  }, [id]);
  useEffect(() => { if (wanted) load(); }, [wanted, load]);
  useEffect(() => {
    window.addEventListener('cfs-stock-changed', load);
    return () => window.removeEventListener('cfs-stock-changed', load);
  }, [load]);

  if (!wanted) return null;
  const blocks = stock ? assignedBlocks(lineStatus, stock.free, stock.container) : [];
  return (
    <s-section heading="Assigned By Container / Freestock">
      <style>{CSS}</style>
      {failed && <s-banner tone="warning">The stock details could not be loaded.</s-banner>}
      {!stock && !failed && <s-text color="subdued">Loading…</s-text>}
      {stock && blocks.length === 0 && <s-text color="subdued">An item is set to Allocated From Stock, but no stock has been given to it yet. Use Allocate from stock lower down.</s-text>}
      {blocks.map((b) => (
        <div className="cfs-assigned" key={b.key}>{b.text.map((t, i) => <div key={i}>{t}</div>)}</div>
      ))}
    </s-section>
  );
}
