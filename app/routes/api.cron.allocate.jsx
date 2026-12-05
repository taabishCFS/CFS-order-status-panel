import { timingSafeEqual } from "node:crypto";
import db from "../db.server";
import { unauthenticated } from "../shopify.server";
import { runAutoAllocation } from "../orders/auto-allocate.server.js";

// The automatic stock jobs. A timer (Render cron job or an outside pinger) calls this every 20 to 30 minutes with
//   Authorization: Bearer <CRON_SECRET>
// It runs only for the shops named in AUTO_ALLOCATE_SHOPS (comma separated); with none named, or no CRON_SECRET, it does nothing.
// Add ?dry=1 to see what it would do without changing anything.
const same = (a, b) => {
  const x = Buffer.from(String(a ?? ""));
  const y = Buffer.from(String(b ?? ""));
  return x.length === y.length && timingSafeEqual(x, y);
};

async function handle(request) {
  const secret = process.env.CRON_SECRET;
  const shops = (process.env.AUTO_ALLOCATE_SHOPS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const bearer = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!secret || !same(bearer, secret)) return Response.json({ error: "not_allowed" }, { status: 401 });
  if (shops.length === 0) return Response.json({ ok: true, note: "AUTO_ALLOCATE_SHOPS is empty: nothing to do" });
  const dryRun = new URL(request.url).searchParams.get("dry") === "1";
  const results = [];
  for (const shop of shops) {
    try {
      const { admin } = await unauthenticated.admin(shop);
      results.push(await runAutoAllocation(db, { shop, graphql: admin.graphql, dryRun }));
    } catch (e) {
      console.error(`Auto allocation for ${shop} failed`, e?.message ?? e);
      results.push({ shop, error: e instanceof Error ? e.message : String(e) });
    }
  }
  for (const r of results) for (const j of r.jobs ?? []) console.log(`Auto allocation ${r.shop} ${j.job}: looked ${j.looked}, allocated ${j.allocated}, partial ${j.partial}, nostock ${j.nostock}, errors ${j.errors.length}${r.dryRun ? " (dry run)" : ""}`);
  return Response.json({ ok: true, results });
}

export const loader = ({ request }) => handle(request);
export const action = ({ request }) => handle(request);
