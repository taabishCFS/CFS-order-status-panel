import db from "../db.server";
import { refuseUnlessCron } from "../orders/cron-auth.server";
import { autoShops } from "../orders/auto-shops";
import { refuseIfLimited } from "../orders/rate-limit.server";
import { acceptConverted, acceptFetched, convertJobs, workerJobs } from "../stock/stock-fetch.server";

const json = (body, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });

// The fetch worker (a separate program outside Render, run on a timer) talks to the app only here, with  Authorization: Bearer <WORKER_SECRET>.
//   GET  ?what=fetch    -> the suppliers to fetch now, each with its website login (decrypted for this call)
//   GET  ?what=convert  -> stock files that need a converter (PDF, .xls, or a supplier with its own layout), with their bytes
//   POST { fetched: { supplierId, filename, base64 } | { supplierId, error } }   a fetched file, or why it failed
//   POST { converted: { fileId, filename, base64 } | { fileId, error } }          the converted standard CSV
// It works for the first shop in AUTO_ALLOCATE_SHOPS unless ?shop= names another of them.
const shopOf = (request) => {
  const shops = autoShops();
  const want = new URL(request.url).searchParams.get("shop");
  return want ? (shops.includes(want) ? want : null) : shops[0] ?? null;
};
const guard = (request) => refuseUnlessCron(request, process.env.WORKER_SECRET) ?? refuseIfLimited(request, "worker", { limit: 240 });

export const loader = async ({ request }) => {
  const refused = guard(request);
  if (refused) return refused;
  const shop = shopOf(request);
  if (!shop) return json({ error: "no_shop" }, 404);
  const what = new URL(request.url).searchParams.get("what");
  if (what === "fetch") return json({ ok: true, ...(await workerJobs(db, shop)) });
  if (what === "convert") return json({ ok: true, ...(await convertJobs(db, shop)) });
  return json({ error: "bad_request" }, 400);
};

export const action = async ({ request }) => {
  const refused = request.method === "POST" ? guard(request) : json({ error: "method_not_allowed" }, 405);
  if (refused) return refused;
  const shop = shopOf(request);
  if (!shop) return json({ error: "no_shop" }, 404);
  let body;
  try { body = await request.json(); } catch { return json({ error: "bad_request" }, 400); }
  const bytes = (b) => Buffer.from(String(b ?? ""), "base64");
  let done;
  if (body?.fetched) done = await acceptFetched(db, shop, { supplierId: body.fetched.supplierId, filename: body.fetched.filename, content: bytes(body.fetched.base64), error: body.fetched.error });
  else if (body?.converted) done = await acceptConverted(db, shop, { fileId: body.converted.fileId, fileIds: body.converted.fileIds, filename: body.converted.filename, content: bytes(body.converted.base64), error: body.converted.error });
  else return json({ error: "bad_request" }, 400);
  return done.ok ? json(done) : json({ error: done.error, message: done.message }, done.error === "not_found" ? 404 : 400);
};
