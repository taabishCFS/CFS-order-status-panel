// "Assigned By Container / Freestock" (legacy order page): where the stock given to the order came from.
import type { CancelledStock, GivenStock } from './stockAllocation';

export const ALLOCATED_FROM_STOCK = 43;
// Status 63 (Allocated From Container Stock) is not used: assigning container stock by hand leaves the status alone.
export const isAllocatedStatus = (statusId: number | null | undefined): boolean => statusId === ALLOCATED_FROM_STOCK;

export interface AssignedLine { code: string; qty: number; source: 'container' | 'free'; lines: string[]; orderLine: string }

/** The text block for one allocation, as the legacy page worded it. */
export function describeAllocation(a: GivenStock, source: 'container' | 'free'): string[] {
  const where = a.warehouseCode ? ` (${a.warehouseCode})` : '';
  if (source === 'container') {
    return [`${a.productCode}${where} X ${a.qty}`, `Container : ${a.containerNo ?? ''},`, `Vendor : ${a.brand}${a.expectedDate ? `, Date : ${a.expectedDate}` : ''}`];
  }
  return [`${a.productCode} X ${a.qty} From Freestock${a.warehouseCode ? ` : ${a.warehouseCode}` : ''}`, `Order line #${a.lineId.split('/').pop()}`];
}

/** The text of a cancelled container allocation (the box draws it struck through). */
export const describeCancelled = (c: CancelledStock): string[] => {
  const where = c.warehouseCode ? ` (${c.warehouseCode})` : '';
  return [`${c.productCode}${where} X ${c.qty}`, `Container : ${c.containerNo},`, `Vendor : ${c.brand}${c.expectedDate ? `, Date : ${c.expectedDate}` : ''}`];
};

/** Allocations to show. Like the legacy box there is no status rule: any stock given to the order shows, container first. */
export function assignedBlocks(free: GivenStock[], container: GivenStock[], cancelled: CancelledStock[] = []): { key: string; id: string; source: 'container' | 'free'; text: string[]; struck?: boolean }[] {
  return [
    ...container.map((a) => ({ key: `c-${a.id}`, id: a.id, source: 'container' as const, text: describeAllocation(a, 'container') })),
    ...cancelled.map((c) => ({ key: `x-${c.id}`, id: c.id, source: 'container' as const, text: describeCancelled(c), struck: true })),
    ...free.map((a) => ({ key: `f-${a.id}`, id: a.id, source: 'free' as const, text: describeAllocation(a, 'free') })),
  ];
}

// Legacy order page buttons on each item: green "Free stock listed item" and red "Allocate from container".
// The free-stock button is hidden for these statuses (Collection/Display Stock, Container Stock, Exchange/Display Stock, Exchange/SBTS, Send Back to Supplier, Collection/SBTS).
const NO_FREE_BUTTON = new Set([46, 40, 47, 49, 17, 44]);
export const showFreeButton = (statusId: number | null | undefined, optionCount: number): boolean => optionCount > 0 && !NO_FREE_BUTTON.has(statusId ?? -1);
export const showContainerButton = (optionCount: number): boolean => optionCount > 0;

/**
 * Which one button an item gets. An item is either free stock or container stock, never both.
 * Stock already given decides it. Otherwise the brand does: HUMZ items use container stock, every other brand uses free stock.
 */
export function stockButtonFor(statusId: number | null | undefined, freeOptions: number, containerOptions: number, freeGiven: number, containerGiven: number, humz = false): 'free' | 'container' | null {
  if (containerGiven > 0) return 'container';
  if (freeGiven > 0) return 'free';
  if (humz) return showContainerButton(containerOptions) ? 'container' : null;
  return showFreeButton(statusId, freeOptions) ? 'free' : null;
}
