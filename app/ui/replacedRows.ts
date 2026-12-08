// The old order page keeps an item that was swapped for another on the table, greyed out, so the team can see what was ordered before.
// Shopify keeps such an item on the order with a current quantity of 0. The history entry written when the product was changed says
// who changed it and names both products in the same words, which is how a greyed row is matched to its replacement and its operator.
import type { HistoryEntry } from '../../extensions/cfs-order-status/src/types';
import type { DetailLine } from './orderDetail';

const minor = (m: { amount: string } | null) => (m ? Math.round(Number(m.amount) * 100) : 0);

/** "Oslo Sideboard (Oak) x 2 = £239.98": the words the product-change history entry uses. */
export function lineWords(l: Pick<DetailLine, 'title' | 'variantTitle' | 'quantity' | 'unit'>): string {
  const option = l.variantTitle && l.variantTitle !== 'Default Title' ? ` (${l.variantTitle})` : '';
  return `${l.title}${option} x ${l.quantity} = £${((minor(l.unit) * l.quantity) / 100).toFixed(2)}`;
}

const productEntries = (history: HistoryEntry[]) => history.filter((e) => e.scope === 'product' && e.values?.[0]);

/** Who swapped this greyed-out item, and when. Null when the history does not say. */
export function replacedBy(history: HistoryEntry[], removed: DetailLine): { name: string; at: string } | null {
  const words = lineWords(removed);
  const entry = productEntries(history).find((e) => e.values?.[0]?.from === words);
  return entry ? { name: entry.by.name, at: entry.at } : null;
}

/**
 * Where each greyed-out row goes: directly above the product that finally replaced it. An item swapped for another that was later swapped
 * again follows the chain to the product now on the order, oldest swap first. `before` maps a current line id to the greyed rows above it;
 * `top` holds those with no match (for example an item removed in Shopify itself).
 */
export function placeRemoved(lines: DetailLine[], removed: DetailLine[], history: HistoryEntry[]): { before: Map<string, DetailLine[]>; top: DetailLine[] } {
  const entries = productEntries(history);
  const live = new Map(lines.map((l) => [lineWords(l), l]));
  const gone = new Map(removed.map((r) => [lineWords(r), r]));
  const before = new Map<string, { row: DetailLine; depth: number }[]>();
  const top: DetailLine[] = [];
  for (const r of removed) {
    let words = lineWords(r);
    let depth = 0;
    let target: DetailLine | undefined;
    for (let step = 0; step < 50; step += 1) {
      const to = entries.find((e) => e.values?.[0]?.from === words)?.values?.[0]?.to;
      if (!to) break;
      target = live.get(to);
      if (target) break;
      if (!gone.has(to) || to === words) break;
      words = to;
      depth += 1;
    }
    if (target) before.set(target.id, [...(before.get(target.id) ?? []), { row: r, depth }]);
    else top.push(r);
  }
  const ordered = new Map<string, DetailLine[]>();
  for (const [id, rows] of before) ordered.set(id, rows.sort((x, y) => y.depth - x.depth).map((x) => x.row));
  return { before: ordered, top };
}
