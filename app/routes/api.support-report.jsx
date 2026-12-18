import db from "../db.server";
import { authenticate } from "../shopify.server";
import { parseReportParams, supportReport } from "../support/report.server";

// GET ?from=yyyy-mm-dd&to=yyyy-mm-dd&queue=support|sales: the support figures for tickets that arrived in those days. Everyone signed in can read it.
export const loader = async ({ request }) => {
  const { session, cors } = await authenticate.admin(request);
  return cors(Response.json(await supportReport(db, session.shop, parseReportParams(new URL(request.url).searchParams))));
};
