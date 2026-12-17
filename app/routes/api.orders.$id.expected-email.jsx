import { authenticateOrder } from "../orders/order-scope.server";
import db from "../db.server";
import { permShop } from "../staff/home-shop";
import { readMailConfig } from "../email/config.server";
import { expectedUpdate, readExpectedUpdate } from "../email/expected-update.server";
import { lineLeadDays } from "../orders/lead-time.server";
import { runEmailTick } from "../email/worker.server";
import { authenticate } from "../shopify.server";
import { refusal } from "../staff/permissions.server";
import { staffFromSession } from "../staff/staff.server";

const STATUS = { no_order: 404, email_off: 409, no_expected_date: 422, no_items: 422, no_recipient: 422 };

// The browser sends an OPTIONS preflight before the POST; authenticate.admin answers it.
export const loader = async ({ request }) => {
  const { cors } = await authenticate.admin(request);
  return cors(Response.json({ error: "method_not_allowed" }, { status: 405 }));
};

// POST { action: "preview" | "send", condition, lines, idempotencyKey }: the expected-date update email. Staff who may email customers only.
export const action = async ({ request, params }) => {
  const { session, admin, cors } = await authenticateOrder(request, params);
  const json = (body, status = 200) => cors(Response.json(body, { status }));
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (!/^\d{1,20}$/.test(params.id ?? "")) return json({ error: "bad_request" }, 400);
  const staff = staffFromSession(session);
  if (!staff) return json({ error: "staff_not_verified" }, 403);
  { const no = await refusal(db, permShop(session), staff, "edit_orders"); if (no) return json(no, 403); }
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "bad_request" }, 400);
  }
  const read = readExpectedUpdate(body);
  if (read.error) return json({ error: read.error }, 400);
  const orderId = `gid://shopify/Order/${params.id}`;
  // The products' delivery times show which items are late. If Shopify cannot be read the email falls back to the Delayed status alone.
  const leadDays = await lineLeadDays(admin.graphql, orderId).catch((e) => { console.error("Expected email: delivery times not read", e?.message ?? e); return {}; });
  const done = await expectedUpdate(db, { shop: session.shop, orderId, request: read.value, actor: staff, config: readMailConfig(process.env), leadDays });
  if (!done.ok) return json({ error: done.code }, STATUS[done.code] ?? 400);
  const { rows, ...rest } = done;
  if (rows.length > 0) void runEmailTick({ db }).catch((error) => console.error("Email send pass failed", error?.message ?? error));
  return json(rest);
};
