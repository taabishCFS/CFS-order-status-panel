import db from "../db.server";
import { permShop } from "../staff/home-shop";
import { getDollarRate, setDollarRate } from "../settings/shop-settings.server";
import { authenticate } from "../shopify.server";
import { refusal } from "../staff/permissions.server";
import { staffFromSession } from "../staff/staff.server";

const json = (cors, body, status = 200) => cors(Response.json(body, { status }));

// GET: the app-wide settings ({ dollarRate }). Also answers the browser's OPTIONS preflight.
export const loader = async ({ request }) => {
  const { session, cors } = await authenticate.admin(request);
  return json(cors, { dollarRate: await getDollarRate(db, session.shop) });
};

// POST { dollarRate }: save the dollar-to-pound rate. Staff who may edit stock only.
export const action = async ({ request }) => {
  const { session, cors } = await authenticate.admin(request);
  if (request.method !== "POST") return json(cors, { error: "method_not_allowed" }, 405);
  const staff = staffFromSession(session);
  if (!staff) return json(cors, { error: "staff_not_verified" }, 403);
  { const no = await refusal(db, permShop(session), staff, "stock"); if (no) return json(cors, no, 403); }
  let body;
  try {
    body = await request.json();
  } catch {
    return json(cors, { error: "bad_request" }, 400);
  }
  const done = await setDollarRate(db, session.shop, body?.dollarRate, staff);
  return done.ok ? json(cors, { ok: true, dollarRate: done.dollarRate }) : json(cors, { error: done.error, message: done.message }, 400);
};
