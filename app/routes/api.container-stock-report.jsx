import db from "../db.server";
import { scopedDb } from "../orders/scoped-db.server";
import { containerStockReport, parseStockReportParams } from "../orders/container-stock-report.server";
import { authenticate } from "../shopify.server";

// GET ?from=&to=&view=data|reports&factory=: the Container Stock Report. Read only.
// This loader also answers the browser's OPTIONS preflight.
export const loader = async ({ request }) => {
  const { session, cors } = await authenticate.admin(request);
  const p = parseStockReportParams(new URL(request.url).searchParams);
  return cors(Response.json(await containerStockReport(await scopedDb(db, session.shop), session.shop, p)));
};
