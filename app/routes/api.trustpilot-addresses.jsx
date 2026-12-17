import db from "../db.server";
import { permShop } from "../staff/home-shop";
import { listTrustpilotAddresses, readTrustpilotAddress, setTrustpilotAddress } from "../email/trustpilot-addresses.server.js";
import { authenticate } from "../shopify.server";
import { refusal } from "../staff/permissions.server";
import { staffFromSession } from "../staff/staff.server";

const json = (cors, body, status = 200) => cors(Response.json(body, { status }));

// GET: the Trustpilot invitation address of each brand ({ sites: [{ code, name, address }] }).
export const loader = async ({ request }) => {
  const { session, cors } = await authenticate.admin(request);
  return json(cors, { sites: await listTrustpilotAddresses(db, session.shop) });
};

// POST { code, address }: save one brand's address (an empty address clears it). Needs the "Manage permissions" permission.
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
  const read = readTrustpilotAddress(body);
  if (read.error) return json(cors, { error: read.error, message: read.message }, 400);
  const done = await setTrustpilotAddress(db, session.shop, read.value);
  return done.ok ? json(cors, { ok: true, address: done.address }) : json(cors, { error: done.error, message: done.message }, 404);
};
