import { timingSafeEqual } from "node:crypto";
import db from "../db.server";
import { readMailConfig } from "../email/config.server";
import { runBalanceReminders } from "../orders/balance-reminder.server.js";
import { getNotifyEmails } from "../settings/notify-emails.server.js";
import { autoShops } from "../orders/auto-shops.js";
import { unauthenticated } from "../shopify.server";

// The daily balance reminders (old cronInstockBalance). A timer calls this once a day with
//   Authorization: Bearer <CRON_SECRET>
// It runs for the shops named in AUTO_ALLOCATE_SHOPS. An order is reminded at most once every 7 days. The email worker sends them (MAIL_MODE applies).
const same = (a, b) => {
  const x = Buffer.from(String(a ?? ""));
  const y = Buffer.from(String(b ?? ""));
  return x.length === y.length && timingSafeEqual(x, y);
};

async function handle(request) {
  const secret = process.env.CRON_SECRET;
  const bearer = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!secret || !same(bearer, secret)) return Response.json({ error: "not_allowed" }, { status: 401 });
  const shops = autoShops();
  if (shops.length === 0) return Response.json({ ok: true, note: "AUTO_ALLOCATE_SHOPS is empty: nothing to do" });
  const config = readMailConfig(process.env);
  if (!config.enabled) return Response.json({ ok: true, note: `Email is off (${config.reason}): nothing queued` });
  const results = [];
  for (const shop of shops) {
    try {
      const { admin } = await unauthenticated.admin(shop);
      results.push({ shop, ...(await runBalanceReminders(db, { shop, graphql: admin.graphql, config, copyTo: (await getNotifyEmails(db, shop)).balanceCopyTo })) });
    } catch (e) {
      console.error(`Balance reminders for ${shop} failed`, e?.message ?? e);
      results.push({ shop, error: e instanceof Error ? e.message : String(e) });
    }
  }
  return Response.json({ ok: true, results });
}

export const loader = ({ request }) => handle(request);
export const action = ({ request }) => handle(request);
