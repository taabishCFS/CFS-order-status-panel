import { authenticateOrder } from "../orders/order-scope.server";
import db from "../db.server";
import { permShop } from "../staff/home-shop";
import { addDamage, orderDamage, readDamageAdd, readDamageStage, stageDamage } from "../orders/damage-items.server";

import { refusal } from "../staff/permissions.server";
import { staffFromSession } from "../staff/staff.server";

const ID = /^\d{1,20}$/;
const STATUS = { bad_request: 400, not_image: 400, too_big: 400, no_item: 400, bad_qty: 400, no_photo: 400, too_many: 409, shopify: 502 };

// GET: this order's damage photos. Also answers the browser's OPTIONS preflight.
export const loader = async ({ request, params }) => {
  const { admin, session, cors } = await authenticateOrder(request, params);
  if (!ID.test(params.id ?? "")) return cors(Response.json({ error: "bad_request" }, { status: 400 }));
  return cors(Response.json(await orderDamage(db, admin.graphql, session.shop, `gid://shopify/Order/${params.id}`)));
};

// POST { stage: { filename, mimeType, size } }: where to upload the photo.
// POST { add: { lineId, qty, reason, resourceUrl, filename } }: record the damage with the uploaded photo. Verified staff only.
export const action = async ({ request, params }) => {
  const { admin, session, cors } = await authenticateOrder(request, params);
  const json = (body, status = 200) => cors(Response.json(body, { status }));
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const staff = staffFromSession(session);
  if (!staff) return json({ error: "staff_not_verified" }, 403);
  { const no = await refusal(db, permShop(session), staff, "damage_items"); if (no) return json(no, 403); }
  if (!ID.test(params.id ?? "")) return json({ error: "bad_request" }, 400);
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "bad_request" }, 400);
  }
  const read = body?.stage ? readDamageStage(body.stage) : body?.add ? readDamageAdd(body.add) : { error: "bad_request" };
  if (read.error) return json({ error: read.error }, STATUS[read.error] ?? 400);
  try {
    const done = body.stage
      ? await stageDamage(admin.graphql, read.value)
      : await addDamage(db, admin.graphql, session.shop, `gid://shopify/Order/${params.id}`, read.value, staff);
    return done.ok ? json(done) : json({ error: done.error, message: done.message }, STATUS[done.error] ?? 400);
  } catch (e) {
    return json({ error: "shopify", message: e instanceof Error ? e.message : String(e) }, 502);
  }
};
