import { authenticate } from "../shopify.server";
import db from "../db.server";
import { backfillPage } from "../orders/backfill.server";
import { stateInDb, withOrderState } from "../orders/order-state.server";

// The browser sends an OPTIONS preflight before a POST from the extension. React Router gives that to a loader, and
// authenticate.admin answers it. Without this the browser reports "Failed to fetch".
export const loader = async ({ request }) => {
  const { cors } = await authenticate.admin(request);
  return cors(Response.json({ error: "method_not_allowed" }, { status: 405 }));
};

// POST { after, newest } copies one page of existing orders into the mirror. A caller repeats with the returned endCursor.
export const action = async ({ request }) => {
  const { admin, session, cors } = await authenticate.admin(request);
  if (request.method !== "POST") return cors(new Response(null, { status: 405 }));
  const body = await request.json().catch(() => ({}));
  const after = typeof body?.after === "string" ? body.after : null;
  try {
    const graphql = (await stateInDb(db, session.shop)) ? withOrderState(db, session.shop, admin.graphql) : admin.graphql;
    const page = await backfillPage({ db, graphql, shop: session.shop, after, newest: body?.newest === true });
    return cors(Response.json(page));
  } catch (error) {
    // Without this the browser only sees "Failed to fetch" (an error response with no CORS headers).
    console.error("Backfill page failed", error?.message ?? error);
    return cors(Response.json({ error: "backfill_failed", message: error?.message ?? "unknown" }, { status: 500 }));
  }
};
