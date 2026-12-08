import { timingSafeEqual } from "node:crypto";
import db from "../db.server";
import { readMailConfig } from "../email/config.server";
import { queueContainerAlerts } from "../orders/container-alert.server.js";
import { getNotifyEmails } from "../settings/notify-emails.server.js";
import { autoShops } from "../orders/auto-shops.js";

// The daily container alert (old cronIncomingContainerAlert). A timer calls this once a day with
//   Authorization: Bearer <CRON_SECRET>
// It runs for the shops named in AUTO_ALLOCATE_SHOPS and queues the emails; the email worker sends them (and honours MAIL_MODE).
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
  const results = [];
  for (const shop of shops) {
    try {
      results.push({ shop, ...(await queueContainerAlerts(db, { shop, config, to: (await getNotifyEmails(db, shop)).containerAlertTo })) });
    } catch (e) {
      console.error(`Container alert for ${shop} failed`, e?.message ?? e);
      results.push({ shop, error: e instanceof Error ? e.message : String(e) });
    }
  }
  return Response.json({ ok: true, results });
}

export const loader = ({ request }) => handle(request);
export const action = ({ request }) => handle(request);
