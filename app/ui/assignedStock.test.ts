import { describe, expect, it } from 'vitest';
import { assignedBlocks, describeAllocation, isAllocatedStatus } from './assignedStock';
import type { GivenStock } from './stockAllocation';

const base: GivenStock = { id: 'a1', lineId: 'gid://shopify/LineItem/2678444', qty: 3, unitCost: '', addedByName: null, createdAt: '', brand: 'Taitian Marble', productName: 'x', productCode: 'HL01', warehouseCode: '10-03-07' };

describe('assigned stock box', () => {
  it('knows the two allocated statuses', () => {
    expect(isAllocatedStatus(43)).toBe(true);
    expect(isAllocatedStatus(63)).toBe(true);
    expect(isAllocatedStatus(4)).toBe(false);
    expect(isAllocatedStatus(undefined)).toBe(false);
  });
  it('words container stock like the legacy page', () => {
    expect(describeAllocation({ ...base, containerNo: '31', expectedDate: '07/12/2026' }, 'container')).toEqual(['HL01 (10-03-07) X 3', 'Container : 31,', 'Vendor : Taitian Marble, Date : 07/12/2026']);
  });
  it('words free stock like the legacy page', () => {
    expect(describeAllocation({ ...base, qty: 1, warehouseCode: 'WHS : FSS17676' }, 'free')).toEqual(['HL01 X 1 From Freestock : WHS : FSS17676', 'Order line #2678444']);
  });
  it('shows only lines whose status is allocated', () => {
    const other = { ...base, id: 'a2', lineId: 'gid://shopify/LineItem/9' };
    const out = assignedBlocks({ [base.lineId]: 43, [other.lineId]: 4 }, [base, other], []);
    expect(out.map((b) => b.key)).toEqual(['f-a1']);
  });
});

import { showContainerButton, showFreeButton } from './assignedStock';
describe('item stock buttons (legacy rules)', () => {
  it('free stock button needs matching stock and a status that is not Collection/Display, Container Stock, Exchange, Send Back or SBTS', () => {
    expect(showFreeButton(1, 1)).toBe(true);
    expect(showFreeButton(undefined, 2)).toBe(true);
    expect(showFreeButton(1, 0)).toBe(false);
    for (const hidden of [46, 40, 47, 49, 17, 44]) expect(showFreeButton(hidden, 1)).toBe(false);
  });
  it('container button needs only matching container stock', () => {
    expect(showContainerButton(1)).toBe(true);
    expect(showContainerButton(0)).toBe(false);
  });
});
