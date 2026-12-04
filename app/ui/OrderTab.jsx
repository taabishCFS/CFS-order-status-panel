import { orderTabUrl } from './orderLink';

// A small link beside an order number that opens the order in a new browser tab (still the app, inside the Shopify admin).
export default function OrderTab({ gid }) {
  const url = orderTabUrl(gid);
  if (!url) return null;
  return <s-link href={url} target="_blank" accessibilityLabel="Open this order in a new tab"> ↗</s-link>;
}
