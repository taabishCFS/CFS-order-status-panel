import db from "../db.server";
import { permShop } from "../staff/home-shop";
import { loadStorePayments, saveStorePayments } from "../orders/store-payments.server.js";
import { authenticate } from "../shopify.server";
import { refusal } from "../staff/permissions.server";
import { staffFromSession } from "../staff/staff.server";

const json = (cors, body, status = 200) => cors(Response.json(body, { status }));

// GET: the payment method names that mean "paid at the shop counter" ({ names }).
export const loader = async ({ request }) => {
  const { session, cors } = await authenticate.admin(request);
  const names = await loadStorePayments(db, session.shop);
  return json(cors, { names: names.filter((n) => n !== "-") });
};

// POST { names: [...] }: save them. Needs the "Manage permissions" permission.
export const action = async ({ request }) => {
  const { session, cors } = await authenticate.admin(request);
  if (request.method !== "POST") return json(cors, { error: "method_not_allowed" }, 405);
  const staff = staffFromSession(session);
  if (!staff) return json(cors, { error: "staff_not_verified" }, 403);
  { const no = await refusal(db, permShop(session), staff, "manage_permissions"); if (no) return json(cors, no, 403); }
  let body;
  try { body = await request.json(); } catch { return json(cors, { error: "bad_request" }, 400); }
  const done = await saveStorePayments(db, session.shop, body?.names, staff);
  if (!done.ok) return json(cors, { error: "bad_request", message: "Give up to 30 payment names, each up to 60 characters." }, 400);
  return json(cors, { ok: true, names: (await loadStorePayments(db, session.shop)).filter((n) => n !== "-") });
};
