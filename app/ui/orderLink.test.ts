import { describe, expect, it } from 'vitest';
import { orderPath, orderTabUrl, setShop } from './orderLink';

describe('orderTabUrl', () => {
  it('builds the admin address from the shop parameter', () => {
    expect(orderTabUrl('gid://shopify/Order/8420856463699', '?embedded=1&shop=urban-deco-dev.myshopify.com&host=abc')).toBe('https://admin.shopify.com/store/urban-deco-dev/apps/cfs-order-status-panel/orders/8420856463699');
  });
  it('falls back to the store the frame set when the address has none', () => {
    setShop('urban-deco-dev.myshopify.com');
    expect(orderTabUrl('gid://shopify/Order/5', '')).toBe('https://admin.shopify.com/store/urban-deco-dev/apps/cfs-order-status-panel/orders/5');
    setShop('');
  });
  it('gives nothing when the store or id is not usable', () => {
    expect(orderTabUrl('gid://shopify/Order/1', '')).toBeNull();
    expect(orderTabUrl('gid://shopify/Order/1', '?shop=evil.example.com')).toBeNull();
    expect(orderTabUrl('gid://shopify/Order/abc', '?shop=a.myshopify.com')).toBeNull();
  });
});

describe('orderPath', () => {
  it('is the plain order page for this store, and carries the store for another one', () => {
    expect(orderPath('gid://shopify/Order/5', 'ud.myshopify.com', 'ud.myshopify.com')).toBe('/orders/5');
    expect(orderPath('gid://shopify/Order/5', null, 'ud.myshopify.com')).toBe('/orders/5');
    expect(orderPath('gid://shopify/Order/5', 'b3ab82-4.myshopify.com', 'urban-deco-dev.myshopify.com')).toBe('/orders/5?store=b3ab82-4.myshopify.com');
  });
});
