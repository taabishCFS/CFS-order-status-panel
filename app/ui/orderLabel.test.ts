import { describe, expect, it } from 'vitest';
import { orderLabel } from './orderLabel';

describe('orderLabel', () => {
  it('puts the site code in front of a numeric order number', () => {
    expect(orderLabel('UD', '#3297')).toBe('UD3297');
    expect(orderLabel('cfs', '339031')).toBe('CFS339031');
    expect(orderLabel('TFS', '#65916')).toBe('TFS65916');
  });
  it('leaves a name that is not a plain number, or an order with no site, as it is', () => {
    expect(orderLabel('UD', '#R1234')).toBe('#R1234');
    expect(orderLabel(null, '#1052')).toBe('#1052');
    expect(orderLabel('UD', null)).toBe('');
  });
});
