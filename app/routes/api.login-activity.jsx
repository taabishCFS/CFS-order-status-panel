import db from "../db.server";
import { permShop } from "../staff/home-shop";
import { listLogins, parseLoginParams } from "../staff/login-activity.server";
import { authenticate } from "../shopify.server";
import { refusal } from "../staff/permissions.server";
import { staffFromSession } from "../staff/staff.server";

// GET: the staff login log (who opened the app, from where, and when they were last active). Managers only. This loader also answers the OPTIONS preflight.
export const loader = async ({ request }) => {
  const { session, cors } = await authenticate.admin(request);
  const json = (body, status = 200) => cors(Response.json(body, { status }));
  const staff = staffFromSession(session);
  if (!staff) return json({ error: "staff_not_verified" }, 403);
  const no = await refusal(db, permShop(session), staff, "manage_permissions");
  if (no) return json(no, 403);
  return json(await listLogins(db, session.shop, parseLoginParams(new URL(request.url).searchParams)));
};
