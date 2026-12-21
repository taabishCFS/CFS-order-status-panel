import { timingSafeEqual } from "node:crypto";
import db from "../db.server";
import { autoShops } from "../orders/auto-shops.js";
import { gmailConfig, pollShop } from "../support/gmail.server";

// Reads the connected support mailboxes (Gmail) and turns new mail into tickets. A timer calls this every few minutes with
//   Authorization: Bearer <CRON_SECRET>
// It runs for the shops named in AUTO_ALLOCATE_SHOPS.
const same = (a, b) => {
  const x = Buffer.from(String(a ?? ""));
  const y = Buffer.from(String(b ?? ""));
  return x.length === y.length && timingSafeEqual(x, y);
};

async function handle(request) {
  const secret = process.env.CRON_SECRET;
  const bearer = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!secret || !same(bearer, secret)) return Response.json({ error: "not_allowed" }, { status: 401 });
  const cfg = gmailConfig();
  if (!cfg.ok) return Response.json({ ok: true, note: "Gmail is not configured: nothing to do" });
  const shops = autoShops();
  if (shops.length === 0) return Response.json({ ok: true, note: "AUTO_ALLOCATE_SHOPS is empty: nothing to do" });
  const results = [];
  for (const shop of shops) {
    try { results.push({ shop, mailboxes: await pollShop(db, cfg, shop) }); } catch (e) {
      console.error(`Support mail for ${shop} failed`, e?.message ?? e);
      results.push({ shop, error: e instanceof Error ? e.message : String(e) });
    }
  }
  return Response.json({ ok: true, results });
}

export const loader = ({ request }) => handle(request);
export const action = ({ request }) => handle(request);
