// A read-only store (a test copy of another brand's store) must never be changed in Shopify. The staff app sets this flag when it loads;
// every browser-side write to Shopify checks it first and stops with a plain message.
let blocked = false;
// An order page whose Shopify calls all go through the app's server (an order of another store, or of a sister store whose records live in
// the app): the server keeps the record in the app's own table and refuses real Shopify changes to a read-only store itself, so the
// browser-side block is lifted for that page.
let viaServer = false;

export const setReadOnly = (value: boolean): void => { blocked = value; };
export const setViaServer = (value: boolean): void => { viaServer = value; };
export const isReadOnly = (): boolean => blocked && !viaServer;
export const READ_ONLY_MESSAGE = 'This is a read-only test store: changes are not sent to Shopify, so nothing was saved.';
