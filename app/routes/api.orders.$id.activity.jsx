import db from "../db.server";
import { listActivity } from "../orders/activity.server";
import { authenticate } from "../shopify.server";

const ID = /^\d{1,20}$/;

// GET: emails, internal notes and the review request for this order, newest first (for the order page's Activity log).
export const loader = async ({ request, params }) => {
  const { session, cors } = await authenticate.admin(request);
  if (!ID.test(params.id ?? "")) return cors(Response.json({ error: "bad_request" }, { status: 400 }));
  return cors(Response.json({ events: await listActivity(db, session.shop, `gid://shopify/Order/${params.id}`) }));
};
