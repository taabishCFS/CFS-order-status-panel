import { describe, expect, it } from 'vitest';
import { orderTabUrl } from './orderLink';

describe('orderTabUrl', () => {
  it('builds the admin address from the shop parameter', () => {
    expect(orderTabUrl('gid://shopify/Order/8420856463699', '?embedded=1&shop=urban-deco-dev.myshopify.com&host=abc')).toBe('https://admin.shopify.com/store/urban-deco-dev/apps/cfs-order-status-panel/orders/8420856463699');
  });
  it('gives nothing when the store or id is not usable', () => {
    expect(orderTabUrl('gid://shopify/Order/1', '')).toBeNull();
    expect(orderTabUrl('gid://shopify/Order/1', '?shop=evil.example.com')).toBeNull();
    expect(orderTabUrl('gid://shopify/Order/abc', '?shop=a.myshopify.com')).toBeNull();
  });
});
