import { authenticate } from "../shopify.server";
import db from "../db.server";
import { processOrderWebhook } from "../orders/webhook.server";
import { stateInDb, withOrderState } from "../orders/order-state.server";

// orders/create, orders/updated, orders/cancelled and refunds/create all land here.
// authenticate.webhook refuses any request without Shopify's signature.
export const action = async ({ request }) => {
  const { shop, topic, admin, payload } = await authenticate.webhook(request);
  // A sister store's status records live in our table, so the automatic first status and lead-time dates are saved there too.
  const graphql = admin?.graphql && (await stateInDb(db, shop)) ? withOrderState(db, shop, admin.graphql) : admin?.graphql;
  const { status } = await processOrderWebhook({ db, graphql, shop, topic, payload });
  return new Response(null, { status });
};
