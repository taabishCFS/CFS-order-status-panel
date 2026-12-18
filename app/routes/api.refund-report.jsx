import db from "../db.server";
import { scopedDb } from "../orders/scoped-db.server";
import { parseRefundReportParams, refundReport } from "../orders/refund-report.server";
import { authenticate } from "../shopify.server";

// GET ?from=&to=&view=data|reasons|brands&pay=all|paid|unpaid&reason=: the Refund Transactions report. Read only.
// This loader also answers the browser's OPTIONS preflight.
export const loader = async ({ request }) => {
  const { session, cors } = await authenticate.admin(request);
  const p = parseRefundReportParams(new URL(request.url).searchParams);
  return cors(Response.json(await refundReport(await scopedDb(db, session.shop), session.shop, p)));
};
