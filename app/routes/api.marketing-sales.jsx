import db from "../db.server";
import { permShop } from "../staff/home-shop";
import { scopedDb } from "../orders/scoped-db.server";
import { crossStoreGraphql } from "../orders/cross-store.server";
import { marketingReport, parseMarketingParams } from "../orders/marketing-sales.server";
import { authenticate } from "../shopify.server";
import { refusal } from "../staff/permissions.server";
import { staffFromSession } from "../staff/staff.server";

// GET with the report filters: the Marketing Sales Report. Read only, for verified staff with the Marketing sales permission
// (the old menu showed it to two staff groups only). This loader also answers the browser's OPTIONS preflight.
export const loader = async ({ request }) => {
  const { admin, session, cors } = await authenticate.admin(request);
  const json = (body, status = 200) => cors(Response.json(body, { status }));
  const staff = staffFromSession(session);
  if (!staff) return json({ error: "staff_not_verified", message: "Your Shopify staff account could not be verified." }, 403);
  { const no = await refusal(db, permShop(session), staff, "marketing_sales"); if (no) return json(no, 403); }
  const read = parseMarketingParams(new URL(request.url).searchParams);
  if (read.error) return json({ error: "bad_filters", message: read.error }, 400);
  return json(await marketingReport(await scopedDb(db, session.shop), await crossStoreGraphql(db, session.shop, admin.graphql), session.shop, read.value));
};
