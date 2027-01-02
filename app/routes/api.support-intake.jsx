import db from "../db.server";
import { refuseIfLimited } from "../orders/rate-limit.server.js";
import { scopedDb } from "../orders/scoped-db.server";
import { hubShop } from "../settings/store-setup.server";
import { intakeForm, tokenOk } from "../support/intake.server";

const json = (body, status = 200) => Response.json(body, { status });

// POST { email, name?, subject?, message, orderNumber?, phone?, mailbox?, submissionId? } with the header `x-support-token`: a website form becomes a ticket.
// Called from the website's own server (never from a visitor's browser, which would expose the token). No Shopify sign-in: the token is the key.
export const action = async ({ request }) => {
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  // before the token is checked, so guessing the token is slow
  const limited = refuseIfLimited(request, "support-intake", { limit: 30 });
  if (limited) return limited;
  const secret = process.env.SUPPORT_INTAKE_TOKEN;
  if (!secret) return json({ error: "not_configured" }, 503);
  if (!tokenOk(request.headers.get("x-support-token"), secret)) return json({ error: "bad_token" }, 401);
  let body;
  try { body = await request.json(); } catch { return json({ error: "bad_request" }, 400); }
  const shop = await hubShop(db);
  if (!shop) return json({ error: "no_hub" }, 503);
  const res = await intakeForm(await scopedDb(db, shop), shop, body ?? {});
  return res.ok ? json({ ok: true, created: Boolean(res.created), duplicate: Boolean(res.duplicate), skipped: res.skipped ?? null }) : json({ error: res.error }, 400);
};
