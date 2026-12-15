import type { Actor } from './identity';
import type { CfsStatus } from './statuses';
import type { Change, RefundFlag, StatusExtras, StatusScope, StatusState, ValueChange } from './types';

export function emptyState(): StatusState {
  return { schemaVersion: 1, order: null, lines: {}, history: [] };
}

export interface ChangeInput {
  scope: StatusScope;
  lineIds: string[];
  status: CfsStatus;
  actor: Actor;
  now: string;
  entryId: string;
  extras?: StatusExtras;
  // Every current line of the order, so a cancel can tell a full refund from a part one.
  allLineIds?: string[];
}

const EXTRA_MAX = 500;

// The old app's "Select FS / SBTS / DISP / SCRAP" choices.
export const STOCK_ACTIONS = [
  { value: 'FS', label: 'Free Stock' },
  { value: 'SBTS', label: 'Send Back To Supplier' },
  { value: 'DISP', label: 'Display' },
  { value: 'SCRAP', label: 'Scrap' },
];
// The old app's Cancel Reason choices.
export const CANCEL_REASONS = ['Baught in Error', 'Change of Mind', 'Change Of Mind Before Delivery', 'Change Of Mind After Delivery', 'Delayed', 'Damaged', 'Discontinued', 'Wrong Order', 'Wrong Item Delivered', 'Manufacturing Defect'];

// The calendar date in UK time (so late on a summer evening already counts as the next day), as YYYY-MM-DD.
const ukDate = (iso: string): string => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Europe/London' });

// Keeps only the extras that belong to this status, trimmed and checked. Returns undefined when nothing is left.
function cleanExtras(statusId: number, raw: StatusExtras | undefined): { extras?: StatusExtras; note?: string } {
  const out: StatusExtras = {};
  const notes: string[] = [];
  const text = (value: string | undefined, what: string) => {
    const t = (value ?? '').trim();
    if (t.length > EXTRA_MAX) throw new Error(`${what} is limited to ${EXTRA_MAX} characters`);
    return t;
  };
  // Cancelled, Collection/Free Stock and Exchange/Free Stock all ask for a cancel reason and what happens to the goods.
  if (statusId === 7 || statusId === 45 || statusId === 48) {
    const t = text(raw?.cancelReason, 'The cancel reason');
    if (t) { out.cancelReason = t; notes.push(`Cancel reason: ${t}`); }
    const a = (raw?.stockAction ?? '').trim();
    if (a) {
      if (!STOCK_ACTIONS.some((x) => x.value === a)) throw new Error('Choose Free Stock, Send Back To Supplier, Display or Scrap');
      out.stockAction = a;
      notes.push(`Goods: ${STOCK_ACTIONS.find((x) => x.value === a)!.label}`);
    }
  }
  if (statusId === 15) {
    const t = text(raw?.serviceRemarks, 'Service remarks');
    if (t) { out.serviceRemarks = t; notes.push(`Service remarks: ${t}`); }
  }
  if (statusId === 21) {
    const t = (raw?.creditNoteAmount ?? '').replace(/[£,\s]/g, '');
    if (t) {
      if (!/^\d{1,7}(\.\d{1,2})?$/.test(t)) throw new Error('The credit note amount must be pounds and pence, like 125.50');
      out.creditNoteAmount = Number(t).toFixed(2);
      notes.push(`Credit note amount: ${out.creditNoteAmount}`);
    }
  }
  return Object.keys(out).length ? { extras: out, note: notes.join('. ') } : {};
}

export function applyChange(state: StatusState, input: ChangeInput): StatusState {
  const { scope, lineIds, status, actor, now, entryId } = input;
  if (scope === 'lines' && lineIds.length === 0) throw new Error('Select at least one item');

  const { extras, note } = cleanExtras(status.id, input.extras);
  const stamp = { statusId: status.id, label: status.label, at: now, by: actor, ...(extras ? { extras } : {}) };
  const changes: Change[] = [];
  let order = state.order;
  const lines = { ...state.lines };
  let expected = state.expected;
  let supplierDelivered = state.supplierDelivered;
  const values: ValueChange[] = [];

  if (scope === 'order') {
    changes.push({ target: 'order', fromId: state.order?.statusId ?? null, toId: status.id, toLabel: status.label });
    order = stamp;
  } else {
    for (const lineId of lineIds) {
      changes.push({ target: lineId, fromId: state.lines[lineId]?.statusId ?? null, toId: status.id, toLabel: status.label });
      lines[lineId] = stamp;
      // In Stock means the goods are here, so any expected arrival date no longer applies.
      if (status.id === 4) supplierDelivered = { ...supplierDelivered, [lineId]: { date: ukDate(now), at: now, by: actor } };
      const previous = state.expected?.[lineId]?.date;
      if (status.id === 4 && previous) {
        expected = { ...expected, [lineId]: { date: null, at: now, by: actor } };
        values.push({ target: lineId, from: previous, to: null });
      }
    }
  }

  // Cancelling raises a refund flag: full when the whole order or every line is cancelled, otherwise part.
  let refund: RefundFlag | undefined;
  if (status.id === 7) {
    const all = input.allLineIds ?? [];
    const full = scope === 'order' || (all.length > 0 && all.every((id) => lines[id]?.statusId === 7));
    refund = { type: full ? 'full' : 'part', reason: extras?.cancelReason ?? state.refund?.reason ?? null, at: now, by: actor };
  }

  // Like the old system: once every item of the order has the same status, the order takes it too.
  const all = input.allLineIds ?? [];
  if (scope === 'lines' && all.length > 0 && all.every((id) => lines[id]?.statusId === status.id)) order = stamp;

  const entry = { id: entryId, at: now, by: actor, scope, changes, ...(values.length ? { values } : {}), ...(note ? { note } : {}) };
  return {
    ...state,
    ...(values.length || extras || refund || supplierDelivered !== state.supplierDelivered ? { schemaVersion: 2 as const } : {}),
    ...(supplierDelivered !== state.supplierDelivered ? { supplierDelivered } : {}),
    ...(values.length ? { expected } : {}),
    ...(refund ? { refund } : {}),
    order,
    lines,
    history: [...state.history, entry],
  };
}

export function reconcileLines(
  state: StatusState,
  currentLineIds: string[],
): { active: string[]; removed: string[] } {
  const current = new Set(currentLineIds);
  return {
    active: currentLineIds,
    removed: Object.keys(state.lines).filter((id) => !current.has(id)),
  };
}
