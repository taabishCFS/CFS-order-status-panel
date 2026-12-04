// The order page's Activity log: the Shopify-side history and the app's own events (emails, notes, review) in one list, newest first.
import { callBackendResult } from './backend';
import { describeEntry, scopeLabel } from '../../extensions/cfs-order-status/src/historyText';
import type { HistoryEntry } from '../../extensions/cfs-order-status/src/types';

export interface ServerEvent { id: string; at: string; by: string; type: string; text: string }
export interface LogRow { id: string; at: string; by: string; type: string; lines: string[] }

export async function loadActivity(orderNumericId: string, fetchFn: typeof fetch = fetch): Promise<ServerEvent[] | null> {
  try {
    const res = await callBackendResult(`/api/orders/${orderNumericId}/activity`, undefined, fetchFn);
    const events = (res.body as { events?: ServerEvent[] } | null)?.events;
    return res.ok && Array.isArray(events) ? events : null;
  } catch {
    return null;
  }
}

/** Merges history entries and server events into rows, newest first. */
export function buildLog(history: HistoryEntry[], events: ServerEvent[], titleOf: (target: string) => string): LogRow[] {
  const rows: LogRow[] = [
    ...history.map((h) => ({ id: `h-${h.id}`, at: h.at, by: `${h.by.name}${h.by.source === 'self-declared' ? ' (unverified)' : ''}`, type: scopeLabel(h.scope), lines: describeEntry(h, titleOf).filter(Boolean) })),
    ...events.map((e) => ({ id: e.id, at: e.at, by: e.by, type: e.type, lines: [e.text] })),
  ];
  return rows.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
