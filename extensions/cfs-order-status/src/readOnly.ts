// A read-only store (a test copy of another brand's store) must never be changed in Shopify. The staff app sets this flag when it loads;
// every browser-side write to Shopify checks it first and stops with a plain message.
let blocked = false;

export const setReadOnly = (value: boolean): void => { blocked = value; };
export const isReadOnly = (): boolean => blocked;
export const READ_ONLY_MESSAGE = 'This is a read-only test store: changes are not sent to Shopify, so nothing was saved.';
