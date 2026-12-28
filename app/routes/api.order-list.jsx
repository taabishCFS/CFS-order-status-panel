import db from "../db.server";
import { warmConfigurator } from "../configurator/warmup.server";
import { listOrders } from "../orders/list-query.server";
import { parseListParams } from "../orders/list-rules";
import { storeScope } from "../orders/store-scope.server";
import { authenticate } from "../shopify.server";

// GET: one page of the By Order list. On the hub store it also lists every other store's orders, for viewing only.
// This loader also answers the browser's preflight.
export const loader = async ({ request }) => {
  const { session, cors } = await authenticate.admin(request);
  warmConfigurator(); // staff are about to open an order: wake the configurator
  const params = parseListParams(new URL(request.url).searchParams);
  const { shops, options } = await storeScope(db, session.shop);
  return cors(Response.json({ ...(await listOrders(db, shops, params, session.shop)), stores: options }));
};
