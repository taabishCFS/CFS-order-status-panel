import { signExportLink } from "../orders/export-link.server";
import { parseRange, reportFilename, todayLondon } from "../orders/container-vendor-report";
import { authenticate } from "../shopify.server";
import { staffFromSession } from "../staff/staff.server";

// GET ?preset=this_week|...|custom&start=YYYY-MM-DD&end=YYYY-MM-DD: a signed five-minute link to the Container by Vendor spreadsheet.
// The file itself is served by /exports/container-vendor. Verified staff only.
export const loader = async ({ request }) => {
  const { session, cors } = await authenticate.admin(request);
  const json = (body, status = 200) => cors(Response.json(body, { status }));
  if (!staffFromSession(session)) return json({ error: "staff_not_verified" }, 403);
  const q = new URL(request.url).searchParams;
  const range = parseRange({ preset: q.get("preset") ?? "", start: q.get("start") ?? "", end: q.get("end") ?? "" }, todayLondon());
  if (!range) return json({ error: "bad_dates", message: "Please choose a valid date range (From must not be after To)." }, 400);
  const query = new URLSearchParams({ start: range.start, end: range.end, preset: range.preset });
  const token = signExportLink({ shop: session.shop, kind: "container-vendor", query: query.toString() }, process.env.SHOPIFY_API_SECRET);
  const base = (process.env.SHOPIFY_APP_URL ?? "").replace(/\/$/, "");
  return json({ url: `${base}/exports/container-vendor?t=${encodeURIComponent(token)}`, filename: reportFilename(range) });
};
