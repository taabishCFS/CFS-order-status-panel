import db from "../db.server";
import { refuseIfLimited } from "../orders/rate-limit.server.js";
import { parseRange, reportFilename, todayLondon } from "../orders/container-vendor-report";
import { buildContainerVendorXlsx } from "../orders/container-vendor-report.server";
import { verifyExportLink } from "../orders/export-link.server";

const refuse = (status, text) => new Response(text, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });

// GET ?t=<signed link>: the Container by Vendor spreadsheet as a download. The link (made by /api/container-vendor-report for verified staff) is the proof.
export const loader = async ({ request }) => {
  const limited = refuseIfLimited(request, "exports", { limit: 60 });
  if (limited) return limited;
  const link = verifyExportLink(new URL(request.url).searchParams.get("t"), process.env.SHOPIFY_API_SECRET);
  if (!link.ok) return refuse(403, link.reason === "expired" ? "This download link has expired. Go back to the app and press Download XLSX again." : "This download link is not valid.");
  if (link.kind !== "container-vendor") return refuse(400, "Unknown report.");
  const q = new URLSearchParams(link.query);
  const today = todayLondon();
  const range = parseRange({ preset: "custom", start: q.get("start") ?? "", end: q.get("end") ?? "" }, today);
  if (!range) return refuse(400, "Unknown report.");
  const file = await buildContainerVendorXlsx(db, { shop: link.shop, start: range.start, end: range.end, today });
  const time = new Date().toLocaleTimeString("en-GB", { timeZone: "Europe/London", hour12: false }).replace(/:/g, "");
  const name = reportFilename({ preset: q.get("preset") ?? "", start: range.start, end: range.end }, time);
  return new Response(file, {
    headers: { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": `attachment; filename="${name}"`, "cache-control": "no-store" },
  });
};
