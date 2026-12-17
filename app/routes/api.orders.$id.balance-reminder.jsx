import { authenticateOrder } from "../orders/order-scope.server";
import db from "../db.server";
import { permShop } from "../staff/home-shop";
import { readMailConfig } from "../email/config.server";
import { runEmailTick } from "../email/worker.server";
import { queueBalanceReminder } from "../orders/balance-reminder.server";
import { getNotifyEmails } from "../settings/notify-emails.server";

import { refusal } from "../staff/permissions.server";
import { staffFromSession } from "../staff/staff.server";

const ID = /^\d{1,20}$/;
const STATUS = { no_order: 404, no_balance: 409, no_customer_email: 409, email_off: 409, no_from_address: 409 };

// POST: send the "Gentle Reminder: Balance Payment" email for this order now (the old order page button). Staff who may email customers only.
export const action = async ({ request, params }) => {
  const { session, cors, admin } = await authenticateOrder(request, params);
  const json = (body, status = 200) => cors(Response.json(body, { status }));
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (!ID.test(params.id ?? "")) return json({ error: "bad_request" }, 400);
  const staff = staffFromSession(session);
  if (!staff) return json({ error: "staff_not_verified" }, 403);
  { const no = await refusal(db, permShop(session), staff, "edit_orders"); if (no) return json(no, 403); }
  const done = await queueBalanceReminder(db, { shop: session.shop, orderId: `gid://shopify/Order/${params.id}`, graphql: admin.graphql, config: readMailConfig(process.env), actor: staff, mode: "manual", copyTo: (await getNotifyEmails(db, session.shop)).balanceCopyTo });
  if (!done.ok) return json({ error: done.code }, STATUS[done.code] ?? 400);
  void runEmailTick({ db }).catch((error) => console.error("Email send pass failed", error?.message ?? error));
  return json({ ok: true, queued: done.queued, payLink: done.payLink });
};
