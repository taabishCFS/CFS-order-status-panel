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
