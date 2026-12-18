import db from "../db.server";
import { scopedDb } from "../orders/scoped-db.server";
import { crossStoreGraphql } from "../orders/cross-store.server";
import { parseOutstandingParams, supplierOutstanding } from "../orders/supplier-outstanding.server";
import { authenticate } from "../shopify.server";

// GET ?from=&to=&view=data|reports&status=&brand=: the Supplier Outstanding Summary, with Shopify costs. Read only.
// This loader also answers the browser's OPTIONS preflight.
export const loader = async ({ request }) => {
  const { session, admin, cors } = await authenticate.admin(request);
  const p = parseOutstandingParams(new URL(request.url).searchParams);
  return cors(Response.json(await supplierOutstanding(await scopedDb(db, session.shop), await crossStoreGraphql(db, session.shop, admin.graphql), session.shop, p)));
};
