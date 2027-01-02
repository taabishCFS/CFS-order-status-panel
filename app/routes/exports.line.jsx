import baseDb from "../db.server";
import { refuseIfLimited } from "../orders/rate-limit.server.js";
import { scopedDb } from "../orders/scoped-db.server";
import { crossStoreGraphql } from "../orders/cross-store.server";
import { buildExport } from "../orders/export-query.server";
import { buildChaseCsv } from "../orders/supplier-chase.server";
import { parseChaseParams } from "../orders/supplier-chase-rules";
import { verifyExportLink } from "../orders/export-link.server";
import { exportFilename } from "../orders/export-rules";
import { parseListParams } from "../orders/list-rules";
import { unauthenticated } from "../shopify.server";

const refuse = (status, text) => new Response(text, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });

// GET ?t=<signed link>: the export file as a download. The link (made by /api/line-export for verified staff) is the proof.
export const loader = async ({ request }) => {
  const limited = refuseIfLimited(request, "exports", { limit: 60 });
  if (limited) return limited;
  const link = verifyExportLink(new URL(request.url).searchParams.get("t"), process.env.SHOPIFY_API_SECRET);
  if (!link.ok) return refuse(403, link.reason === "expired" ? "This download link has expired. Go back to the app and press the export button again." : "This download link is not valid.");
  const db = await scopedDb(baseDb, link.shop); // every linked store's rows, like the lists
  if (link.kind === "chaseup" || link.kind === "lapsed") {
    const chase = parseChaseParams(new URLSearchParams(`${link.query}&kind=${link.kind}`));
    const csv = await buildChaseCsv(db, link.shop, chase);
    const filename = link.kind === "lapsed" ? "date-lapsed.csv" : "supplier-chaseup.csv";
    return new Response(csv.csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${filename}"`, "cache-control": "no-store" } });
  }
  if (![1, 2, 3].includes(link.kind)) return refuse(400, "Unknown export.");

  const params = parseListParams(new URLSearchParams(link.query));
  const { admin } = await unauthenticated.admin(link.shop);
  const result = await buildExport({ db, graphql: await crossStoreGraphql(baseDb, link.shop, admin.graphql), shop: link.shop, params, kind: link.kind });
  return new Response(result.csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${exportFilename(link.kind, params.brand)}"`,
      "cache-control": "no-store",
    },
  });
};
