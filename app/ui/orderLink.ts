// "Open in a new tab" for an order: the app's order page inside the Shopify admin, in its own browser tab.
// The address is https://admin.shopify.com/store/<store>/apps/<app handle>/orders/<id>. The store comes from the `shop` address
// parameter Shopify puts on every embedded page. APP_HANDLE is the app's handle in the Shopify admin address (apps/<handle>).
export const APP_HANDLE = 'cfs-order-status-panel';

// The signed-in store, set by the staff frame (the `shop` address parameter is lost after in-app navigation).
let knownShop = '';
export const setShop = (shop: string | null | undefined): void => { knownShop = shop ?? ''; };
export const getShop = (): string => knownShop;

/** The page address of an order. An order of another store carries that store's address, so the page knows to read it from there. */
export const orderPath = (orderGid: string, shop?: string | null, ownShop: string = knownShop): string => {
  const id = orderGid.split('/').pop() ?? '';
  return shop && shop.toLowerCase() !== ownShop.toLowerCase() ? `/orders/${id}?store=${encodeURIComponent(shop)}` : `/orders/${id}`;
};

export function orderTabUrl(orderGid: string, search: string = typeof window === 'undefined' ? '' : window.location.search): string | null {
  const shop = new URLSearchParams(search).get('shop') || knownShop;
  const store = /^([a-z0-9][a-z0-9-]*)\.myshopify\.com$/i.exec(shop)?.[1];
  const id = orderGid.split('/').pop() ?? '';
  return store && /^\d{1,20}$/.test(id) ? `https://admin.shopify.com/store/${store}/apps/${APP_HANDLE}/orders/${id}` : null;
}
