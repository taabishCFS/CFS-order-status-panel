import db from "../db.server";
import { permShop } from "../staff/home-shop";
import { addBrand, listBrandEmails, readBrandEmail, readNewBrand, removeBrand, setBrandEmail, setDefaultBrand } from "../email/brand-emails.server.js";
import { authenticate } from "../shopify.server";
import { refusal } from "../staff/permissions.server";
import { staffFromSession } from "../staff/staff.server";

const json = (cors, body, status = 200) => cors(Response.json(body, { status }));

// GET: each brand's customer service, deliveries and accounts address ({ sites: [...] }).
export const loader = async ({ request }) => {
  const { session, cors } = await authenticate.admin(request);
  return json(cors, { sites: await listBrandEmails(db, session.shop) });
};

// POST { code, field, address }: change one address. Needs the "Manage permissions" permission.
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
  // { add: { code, name } }, { remove: code } and { makeDefault: code } change the list of sites itself.
  if (body?.add) {
    const r = readNewBrand(body.add);
    if (r.error) return json(cors, { error: r.error, message: r.message }, 400);
    const done = await addBrand(db, session.shop, r.value);
    return done.ok ? json(cors, { ok: true }) : json(cors, { error: done.error, message: done.message }, 400);
  }
  if (typeof body?.remove === "string") {
    const done = await removeBrand(db, session.shop, body.remove.trim());
    return done.ok ? json(cors, { ok: true, orders: done.orders }) : json(cors, { error: done.error, message: done.message }, 400);
  }
  if (typeof body?.makeDefault === "string") {
    const done = await setDefaultBrand(db, session.shop, body.makeDefault.trim());
    return done.ok ? json(cors, { ok: true }) : json(cors, { error: done.error, message: done.message }, 400);
  }
  const read = readBrandEmail(body);
  if (read.error) return json(cors, { error: read.error, message: read.message }, 400);
  const done = await setBrandEmail(db, session.shop, read.value);
  return done.ok ? json(cors, { ok: true, address: done.address }) : json(cors, { error: done.error, message: done.message }, 404);
};
