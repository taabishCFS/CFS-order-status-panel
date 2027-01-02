import db from "../db.server";
import { refuseIfLimited } from "../orders/rate-limit.server.js";
import { completeConnect, gmailConfig } from "../support/gmail.server";

const SAY = {
  bad_state: "This sign-in link has expired. Go back to Support settings and press Connect Gmail again.",
  no_mailbox: "That mailbox no longer exists.",
  no_refresh_token: "Google did not give long-lasting access. Press Connect Gmail again and approve everything it asks.",
};
const page = (title, text, status = 200) => new Response(`<!doctype html><meta charset="utf-8"><title>${title}</title><body style="font-family:system-ui;max-width:560px;margin:60px auto;padding:0 20px"><h2>${title}</h2><p>${text.replace(/[<>&]/g, "")}</p><p>You can close this tab and go back to Support settings.</p></body>`, { status, headers: { "content-type": "text/html; charset=utf-8" } });

// Google sends the person back here after they approve. No Shopify sign-in: the signed `state` made by api.gmail.connect says which mailbox this is for.
export const loader = async ({ request }) => {
  const limited = refuseIfLimited(request, "gmail-callback", { limit: 20 });
  if (limited) return limited;
  const url = new URL(request.url);
  const cfg = gmailConfig();
  if (!cfg.ok) return page("Gmail is not set up", "The app is missing its Google settings.", 503);
  if (url.searchParams.get("error")) return page("Not connected", `Google said: ${url.searchParams.get("error")}.`, 400);
  const res = await completeConnect(db, cfg, { code: url.searchParams.get("code") ?? "", state: url.searchParams.get("state") ?? "" });
  if (!res.ok) return page("Not connected", res.message ?? SAY[res.error] ?? `It did not work (${res.error}).`, 400);
  return page("Connected", `${res.address} is connected. New mail now arrives as tickets within a few minutes.`);
};
