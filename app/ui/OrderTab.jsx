import { orderTabUrl } from './orderLink';

// A small link beside an order number that opens the order in a new browser tab (still the app, inside the Shopify admin).
export default function OrderTab({ gid }) {
  const url = orderTabUrl(gid);
  if (!url) return null;
  // A word joiner and a non-breaking space keep the arrow on the same line as the order number, even in a narrow column.
  return <>{'\u2060'}<s-link href={url} target="_blank" accessibilityLabel="Open this order in a new tab">{'\u00a0↗'}</s-link></>;
}
