import { describe, expect, it } from 'vitest';
import { assignedBlocks, describeAllocation, isAllocatedStatus } from './assignedStock';
import type { GivenStock } from './stockAllocation';

const base: GivenStock = { id: 'a1', lineId: 'gid://shopify/LineItem/2678444', qty: 3, unitCost: '', addedByName: null, createdAt: '', brand: 'Taitian Marble', productName: 'x', productCode: 'HL01', warehouseCode: '10-03-07' };

describe('assigned stock box', () => {
  it('knows the two allocated statuses', () => {
    expect(isAllocatedStatus(43)).toBe(true);
    expect(isAllocatedStatus(63)).toBe(false);
    expect(isAllocatedStatus(4)).toBe(false);
    expect(isAllocatedStatus(undefined)).toBe(false);
  });
  it('words container stock like the legacy page', () => {
    expect(describeAllocation({ ...base, containerNo: '31', expectedDate: '07/12/2026' }, 'container')).toEqual(['HL01 (10-03-07) X 3', 'Container : 31,', 'Vendor : Taitian Marble, Date : 07/12/2026']);
  });
  it('words free stock like the legacy page', () => {
    expect(describeAllocation({ ...base, qty: 1, warehouseCode: 'WHS : FSS17676' }, 'free')).toEqual(['HL01 X 1 From Freestock : WHS : FSS17676', 'Order line #2678444']);
  });
  it('shows every allocation on the order whatever the status, container first', () => {
    const other = { ...base, id: 'a2', lineId: 'gid://shopify/LineItem/9' };
    const cont = { ...base, id: 'c1', containerNo: '31', expectedDate: '07/12/2026' };
    expect(assignedBlocks([base, other], [cont]).map((b) => b.key)).toEqual(['c-c1', 'f-a1', 'f-a2']);
    expect(assignedBlocks([], [])).toEqual([]);
    const cancelled = [{ id: 'v1', lineId: 'L', qty: 2, brand: 'HUMZ', containerNo: '12', expectedDate: '', productCode: 'X', warehouseCode: '', reason: 'cancelled', cancelledAt: '' }];
    expect(assignedBlocks([], [], cancelled)).toEqual([expect.objectContaining({ key: 'x-v1', struck: true, text: ['X X 2', 'Container : 12,', 'Vendor : HUMZ'] })]);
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

import { stockButtonFor } from './assignedStock';
describe('one button per item', () => {
  it('other brands use free stock even when container stock exists', () => expect(stockButtonFor(1, 2, 3, 0, 0)).toBe('free'));
  it('other brands get no container button', () => expect(stockButtonFor(1, 0, 3, 0, 0)).toBeNull());
  it('other brands get nothing when the free button is hidden by status', () => expect(stockButtonFor(40, 2, 3, 0, 0)).toBeNull());
  it('HUMZ always uses container stock', () => expect(stockButtonFor(1, 2, 3, 0, 0, true)).toBe('container'));
  it('HUMZ gets no free button', () => expect(stockButtonFor(1, 2, 0, 0, 0, true)).toBeNull());
  it('stock already given decides the kind', () => {
    expect(stockButtonFor(1, 2, 3, 0, 1)).toBe('container');
    expect(stockButtonFor(1, 2, 3, 1, 0)).toBe('free');
  });
  it('nothing when no stock matches', () => expect(stockButtonFor(1, 0, 0, 0, 0)).toBeNull());
});
