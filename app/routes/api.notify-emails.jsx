import db from "../db.server";
import { permShop } from "../staff/home-shop";
import { getNotifyEmails, setNotifyEmails } from "../settings/notify-emails.server.js";
import { authenticate } from "../shopify.server";
import { refusal } from "../staff/permissions.server";
import { staffFromSession } from "../staff/staff.server";

const json = (cors, body, status = 200) => cors(Response.json(body, { status }));

// GET: { containerAlertTo: string[], balanceCopyTo: string[], supplierTestTo: string[] }, the addresses saved on the Settings page.
export const loader = async ({ request }) => {
  const { session, cors } = await authenticate.admin(request);
  return json(cors, await getNotifyEmails(db, session.shop));
};

// POST { key: "containerAlertTo" | "balanceCopyTo" | "supplierTestTo", text }: save one comma separated list (empty clears it). Needs "Manage permissions".
export const action = async ({ request }) => {
  const { session, cors } = await authenticate.admin(request);
  if (request.method !== "POST") return json(cors, { error: "method_not_allowed" }, 405);
  const staff = staffFromSession(session);
  if (!staff) return json(cors, { error: "staff_not_verified" }, 403);
  { const no = await refusal(db, permShop(session), staff, "manage_permissions"); if (no) return json(cors, no, 403); }
  let body;
  try {
    body = await request.json();
  } catch {
    return json(cors, { error: "bad_request" }, 400);
  }
  const done = await setNotifyEmails(db, session.shop, body?.key, body?.text, staff);
  return done.ok ? json(cors, { ok: true, list: done.list }) : json(cors, { error: done.error, message: done.message }, 400);
};
