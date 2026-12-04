// Order Status History (legacy pop-up): every status change on the order, newest first, one row per item changed.
import type { HistoryEntry } from '../../extensions/cfs-order-status/src/types';

export interface StatusRow { id: string; at: string; code: string; name: string; qty: string; statusId: number; status: string; operator: string }
interface LineInfo { id: string; title: string; variantTitle?: string | null; sku?: string | null; quantity: number }

export function statusRows(history: HistoryEntry[], lines: LineInfo[]): StatusRow[] {
  const byId = new Map(lines.map((l) => [l.id, l]));
  const rows: StatusRow[] = [];
  for (const h of history) {
    h.changes.forEach((c, i) => {
      const line = c.target === 'order' ? undefined : byId.get(c.target);
      rows.push({
        id: `${h.id}-${i}`,
        at: h.at,
        code: c.target === 'order' ? '---' : line?.sku || '---',
        name: c.target === 'order' ? 'Whole order' : line ? `${line.title}${line.variantTitle ? ` (${line.variantTitle})` : ''}` : 'Removed line',
        qty: line ? String(line.quantity) : '',
        statusId: c.toId,
        status: c.toLabel,
        operator: `${h.by.name}${h.by.source === 'self-declared' ? ' (unverified)' : ''}`,
      });
    });
  }
  return rows.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

const PALETTE = ['#e8912d', '#d4457f', '#2f7fb8', '#2f9e5b', '#7a5bc4', '#5b6878', '#b9444f'];
/** A steady colour per status, so the same status always has the same pill. */
export const pillColour = (statusId: number): string => PALETTE[Math.abs(statusId) % PALETTE.length];
