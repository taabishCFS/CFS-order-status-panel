import db from "../db.server";
import { scopedDb } from "../orders/scoped-db.server";
import { listClearance, parseClearanceParams } from "../orders/clearance-items.server";
import { authenticate } from "../shopify.server";

// GET ?brand=&status=&q=&page=&all=1: the Clearance Ordered Items list. Read only.
export const loader = async ({ request }) => {
  const { session, cors } = await authenticate.admin(request);
  return cors(Response.json(await listClearance(await scopedDb(db, session.shop), session.shop, parseClearanceParams(new URL(request.url).searchParams))));
};
