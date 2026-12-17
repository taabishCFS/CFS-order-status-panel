import { authenticateRows } from "../orders/order-scope.server";
import db from "../db.server";
import { permShop } from "../staff/home-shop";
import { applyConfiguration } from "../configurator/apply.server";
import { callConfigurator } from "../configurator/client.server";
import { readChange, statusFor } from "../configurator/request.server";
import { authenticate } from "../shopify.server";
import { refusal } from "../staff/permissions.server";
import { staffFromSession } from "../staff/staff.server";

// The browser sends an OPTIONS preflight before a POST from the extension. React Router gives that
// to a loader, and authenticate.admin answers it. Without this the browser reports "Failed to fetch".
export const loader = async ({ request }) => {
  const { cors } = await authenticate.admin(request);
  return cors(Response.json({ error: "method_not_allowed" }, { status: 405 }));
};

// Applies a staff change to one configured line. Needs a verified staff member and a reason.
export const action = async ({ request }) => {
  const { session, admin, cors } = await authenticateRows(request);
  if (request.method !== "POST") return cors(Response.json({ error: "method_not_allowed" }, { status: 405 }));

  const staff = staffFromSession(session);
  if (!staff) return cors(Response.json({ error: "staff_not_verified" }, { status: 403 }));
  { const no = await refusal(db, permShop(session), staff, "edit_orders"); if (no) return cors(Response.json(no, { status: 403 })); }

  let body;
  try {
    body = await request.json();
  } catch {
    return cors(Response.json({ error: "bad_request" }, { status: 400 }));
  }
  const read = readChange(body);
  if (read.error || read.value.expectedVersion === null) return cors(Response.json({ error: "bad_request" }, { status: 400 }));

  const result = await applyConfiguration({
    db,
    graphql: admin.graphql,
    call: (req) => callConfigurator({ ...req, shop: session.shop }),
    staff,
    shop: session.shop,
    ...read.value,
  });
  return cors(Response.json(result, { status: statusFor(result.outcome) }));
};
