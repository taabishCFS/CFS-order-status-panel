import { authenticateOrder } from "../orders/order-scope.server";
import db from "../db.server";
import { permShop } from "../staff/home-shop";
import { listOrderProformas, removeProformaLink } from "../orders/proforma.server";
import { authenticate, unauthenticated } from "../shopify.server";
import { storeScope } from "../orders/store-scope.server";
import { refusal } from "../staff/permissions.server";
import { staffFromSession } from "../staff/staff.server";

const ID = /^\d{1,20}$/;

// GET: the supplier proforma files linked to this order or its lines. Also answers the browser's OPTIONS preflight.
export const loader = async ({ request, params }) => {
  const { admin, session, cors } = await authenticateOrder(request, params);
  if (!ID.test(params.id ?? "")) return cors(Response.json({ error: "bad_request" }, { status: 400 }));
  return cors(Response.json({ proformas: await listOrderProformas(db, admin.graphql, session.shop, `gid://shopify/Order/${params.id}`, async (s) => (s === session.shop ? admin.graphql : (await unauthenticated.admin(s)).admin.graphql)) }));
};

// POST { unlink: linkId }: take a proforma off this order or line (the file stays on its other orders). Staff who may pay suppliers only.
export const action = async ({ request }) => {
  const { session, cors } = await authenticate.admin(request);
  const json = (body, status = 200) => cors(Response.json(body, { status }));
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const staff = staffFromSession(session);
  if (!staff) return json({ error: "staff_not_verified" }, 403);
  { const no = await refusal(db, permShop(session), staff, "pay_suppliers"); if (no) return json(no, 403); }
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "bad_request" }, 400);
  }
  if (!Number.isInteger(body?.unlink)) return json({ error: "bad_request" }, 400);
  return (await removeProformaLink(db, (await storeScope(db, session.shop)).shops, body.unlink)) ? json({ ok: true }) : json({ error: "not_found" }, 404);
};
