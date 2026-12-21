import db from "../db.server";
import { scopedDb } from "../orders/scoped-db.server";
import { permShop } from "../staff/home-shop";
import { refusal } from "../staff/permissions.server";
import { staffFromSession } from "../staff/staff.server";
import { authenticate } from "../shopify.server";
import { authUrl, gmailConfig, makeState } from "../support/gmail.server";

// GET ?mailbox=<id>: the Google sign-in address for that mailbox (the page opens it in a new tab, because Google cannot be shown inside Shopify's frame).
export const loader = async ({ request }) => {
  const { session, cors } = await authenticate.admin(request);
  const json = (body, status = 200) => cors(Response.json(body, { status }));
  const staff = staffFromSession(session);
  if (!staff) return json({ error: "staff_not_verified" }, 403);
  { const no = await refusal(db, permShop(session), staff, "support_manage"); if (no) return json(no, 403); }
  const cfg = gmailConfig();
  if (!cfg.ok) return json({ error: "gmail_not_configured" }, 503);
  const mailbox = await (await scopedDb(db, session.shop)).supportMailbox.findFirst({ where: { id: new URL(request.url).searchParams.get("mailbox") ?? "" } });
  if (!mailbox) return json({ error: "no_mailbox" }, 404);
  return json({ url: authUrl(cfg, mailbox, makeState({ shop: mailbox.shop, mailboxId: mailbox.id, by: staff.name }, cfg.signKey)) });
};
