import { authenticateOrder } from "../orders/order-scope.server";
import db from "../db.server";
import { callConfigurator, ConfiguratorError } from "../configurator/client.server";
import { currentConfiguration } from "../configurator/versions.server";


// The configured lines of one order (the first answer after the configurator slept takes about a minute, so it is waited for up to 45 s): current options, whether each can be edited, and version history.
export const loader = async ({ request, params }) => {
  const { session, admin, cors } = await authenticateOrder(request, params);
  if (!/^\d{1,20}$/.test(params.id ?? "")) return cors(Response.json({ error: "bad_request" }, { status: 400 }));

  try {
    const result = await currentConfiguration(db, (req) => callConfigurator({ ...req, shop: session.shop }, { timeoutMs: 45_000 }), {
      shop: session.shop,
      graphql: admin.graphql,
      orderId: `gid://shopify/Order/${params.id}`,
    });
    return cors(Response.json(result));
  } catch (error) {
    if (!(error instanceof ConfiguratorError)) throw error;
    console.error("Configuration: configurator call failed", error.status, error.code);
    return cors(Response.json({ error: "configurator_unavailable", code: error.code }, { status: 502 }));
  }
};
