// "Assigned By Container / Freestock" (legacy order page): where an item set to Allocated From Stock came from.
import type { GivenStock } from './stockAllocation';

export const ALLOCATED_FROM_STOCK = 43;
export const ALLOCATED_FROM_CONTAINER = 63;
export const isAllocatedStatus = (statusId: number | null | undefined): boolean => statusId === ALLOCATED_FROM_STOCK || statusId === ALLOCATED_FROM_CONTAINER;

export interface AssignedLine { code: string; qty: number; source: 'container' | 'free'; lines: string[]; orderLine: string }

/** The text block for one allocation, as the legacy page worded it. */
export function describeAllocation(a: GivenStock, source: 'container' | 'free'): string[] {
  const where = a.warehouseCode ? ` (${a.warehouseCode})` : '';
  if (source === 'container') {
    return [`${a.productCode}${where} X ${a.qty}`, `Container : ${a.containerNo ?? ''},`, `Vendor : ${a.brand}${a.expectedDate ? `, Date : ${a.expectedDate}` : ''}`];
  }
  return [`${a.productCode} X ${a.qty} From Freestock${a.warehouseCode ? ` : ${a.warehouseCode}` : ''}`, `Order line #${a.lineId.split('/').pop()}`];
}

/** Allocations to show: only those on lines whose status is an "allocated" one, container first (as the legacy box). */
export function assignedBlocks(lineStatus: Record<string, number | undefined>, free: GivenStock[], container: GivenStock[]): { key: string; source: 'container' | 'free'; text: string[] }[] {
  const ok = (a: GivenStock) => isAllocatedStatus(lineStatus[a.lineId]);
  return [
    ...container.filter(ok).map((a) => ({ key: `c-${a.id}`, source: 'container' as const, text: describeAllocation(a, 'container') })),
    ...free.filter(ok).map((a) => ({ key: `f-${a.id}`, source: 'free' as const, text: describeAllocation(a, 'free') })),
  ];
}

// Legacy order page buttons on each item: green "Free stock listed item" and red "Allocate from container".
// The free-stock button is hidden for these statuses (Collection/Display Stock, Container Stock, Exchange/Display Stock, Exchange/SBTS, Send Back to Supplier, Collection/SBTS).
const NO_FREE_BUTTON = new Set([46, 40, 47, 49, 17, 44]);
export const showFreeButton = (statusId: number | null | undefined, optionCount: number): boolean => optionCount > 0 && !NO_FREE_BUTTON.has(statusId ?? -1);
export const showContainerButton = (optionCount: number): boolean => optionCount > 0;

/**
 * Which one button an item gets. An item is either free stock or container stock, never both:
 * stock already given decides it; otherwise free stock (already in the warehouse) wins over a container.
 */
export function stockButtonFor(statusId: number | null | undefined, freeOptions: number, containerOptions: number, freeGiven: number, containerGiven: number): 'free' | 'container' | null {
  if (containerGiven > 0) return showContainerButton(containerOptions) || containerGiven > 0 ? 'container' : null;
  if (freeGiven > 0) return 'free';
  if (showFreeButton(statusId, freeOptions)) return 'free';
  return showContainerButton(containerOptions) ? 'container' : null;
}
