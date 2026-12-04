import { useCallback, useEffect, useState } from 'react';
import { loadOrderStock, type OrderStock } from './stockAllocation';

const EMPTY: OrderStock = { allocations: [], options: {} };

/** Free and container stock for one order. Reloads when any stock is given or taken back. */
export function useOrderStock(id: string) {
  const [data, setData] = useState<{ free: OrderStock; container: OrderStock; loaded: boolean }>({ free: EMPTY, container: EMPTY, loaded: false });
  const load = useCallback(async () => {
    const [free, container] = await Promise.all([loadOrderStock(id, fetch, 'free'), loadOrderStock(id, fetch, 'container')]);
    setData({ free: free.ok ? free.data : EMPTY, container: container.ok ? container.data : EMPTY, loaded: true });
  }, [id]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    window.addEventListener('cfs-stock-changed', load);
    return () => window.removeEventListener('cfs-stock-changed', load);
  }, [load]);
  return data;
}
