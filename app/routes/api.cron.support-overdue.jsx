import { timingSafeEqual } from "node:crypto";
import db from "../db.server";
import { readMailConfig } from "../email/config.server";
import { enqueueEmails } from "../email/outbox.server.js";
import { autoShops } from "../orders/auto-shops.js";
import { queueOverdueDigest } from "../support/tickets.server.js";

// The daily list of support tickets unanswered for more than 24 hours, emailed to the addresses saved on Support settings. A timer calls this once a day with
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
      const row = await db.shopSetting.findUnique({ where: { shop }, select: { ticketAlertTo: true } });
      const to = String(row?.ticketAlertTo ?? "").split(",").map((s) => s.trim()).filter(Boolean);
      results.push({ shop, ...(await queueOverdueDigest(db, enqueueEmails, { shop, config, to })) });
    } catch (e) {
      console.error(`Support overdue digest for ${shop} failed`, e?.message ?? e);
      results.push({ shop, error: e instanceof Error ? e.message : String(e) });
    }
  }
  return Response.json({ ok: true, results });
}

export const loader = ({ request }) => handle(request);
export const action = ({ request }) => handle(request);
