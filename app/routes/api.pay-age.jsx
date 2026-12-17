import db from "../db.server";
import { scopedDb } from "../orders/scoped-db.server";
import { crossStoreGraphql } from "../orders/cross-store.server";
import { listPayAge, parsePayAgeParams } from "../orders/pay-age.server";
import { authenticate } from "../shopify.server";

// GET ?terms=proforma|credit&brand=&from=&to=&page=&all=1: the Proforma or Credit Payment Report, with Shopify costs. Read only.
// This loader also answers the browser's OPTIONS preflight.
export const loader = async ({ request }) => {
  const { session, admin, cors } = await authenticate.admin(request);
  return cors(Response.json(await listPayAge(await scopedDb(db, session.shop), await crossStoreGraphql(db, session.shop, admin.graphql), session.shop, parsePayAgeParams(new URL(request.url).searchParams))));
};
