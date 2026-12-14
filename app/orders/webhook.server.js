// What an order webhook does: re-read the order from Shopify and save it. Repeats and out-of-order deliveries are safe.
import { fetchOrder } from "./fetch-order.server.js";
import { mapOrder } from "./map-order.js";
import { upsertOrder } from "./mirror.server.js";
import { releaseExcessContainerAllocations } from "./container-allocation.server.js";
import { giveFirstStatus } from "./auto-allocate.server.js";
import { setLeadTimeDates } from "./lead-time.server.js";
import { isAutoShop } from "./auto-shops.js";
import { markRepeatTnt } from "../delivery/tnt-repeat.server.js";

// Order webhooks name the order by its gid; a refund names it by its numeric order_id.
function orderIdOf(payload) {
  const gid = payload?.admin_graphql_api_id;
  if (typeof gid === "string" && gid.startsWith("gid://shopify/Order/")) return gid;
  return payload?.order_id ? `gid://shopify/Order/${payload.order_id}` : null;
}

/** Returns { status, outcome }. 500 means "send it again"; every other case is a 200 so Shopify stops retrying. */
export async function processOrderWebhook({ db, graphql, shop, topic, payload }) {
  if (!graphql) {
    console.error(`Webhook ${topic} for ${shop}: no stored access (app uninstalled?)`);
    return { status: 200, outcome: "no_access" };
  }
  const orderId = orderIdOf(payload);
  if (!orderId) {
    console.error(`Webhook ${topic} for ${shop}: payload names no order`);
    return { status: 200, outcome: "no_order_id" };
  }
  try {
    const order = await fetchOrder(graphql, orderId);
    if (!order) return { status: 200, outcome: "order_not_found" };
    const { outcome } = await upsertOrder(db, mapOrder(shop, order));
    if (outcome !== "stale") {
      // Cancelled order or item: the quantity goes back to its container. A failure here must not stop the order being saved.
      try {
        const back = await releaseExcessContainerAllocations(db, { shop, orderId });
        if (back > 0) console.log(`Webhook ${topic} for ${shop}: ${orderId} returned ${back} to container stock`);
      } catch (e) {
        console.error(`Webhook ${topic} for ${shop}: ${orderId} container release failed`, e?.message);
      }
    }
    // A new order starts at Payment Process, for every shop (not only the ones the automatic jobs are on for). Done in the background so Shopify gets its answer quickly.
    if (topic === "ORDERS_CREATE" && outcome !== "stale") {
      // The expected dates follow from each product's delivery time, after the status so the two writes do not collide.
      giveFirstStatus(db, { shop, graphql, orderId })
        .catch((e) => console.error(`Webhook ${topic} for ${shop}: ${orderId} first status failed`, e?.message ?? e))
        .then(() => setLeadTimeDates(db, { shop, graphql, orderId }))
        .catch((e) => console.error(`Webhook ${topic} for ${shop}: ${orderId} expected dates failed`, e?.message ?? e));
      // A product code that was marked FedEx before is marked FedEx again (the carrier mark only; staff can change it). Only for the shops the automatic jobs are on for.
      if (isAutoShop(shop)) markRepeatTnt(db, { shop, orderId }).catch((e) => console.error(`Webhook ${topic} for ${shop}: ${orderId} FedEx repeat failed`, e?.message ?? e));
    }
    console.log(`Webhook ${topic} for ${shop}: ${orderId} ${outcome}`);
    return { status: 200, outcome };
  } catch (error) {
    console.error(`Webhook ${topic} for ${shop}: ${orderId} not saved`, error?.message);
    return { status: 500, outcome: "error" };
  }
}
