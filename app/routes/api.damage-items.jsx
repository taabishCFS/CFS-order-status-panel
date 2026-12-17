import { authenticateRows } from "../orders/order-scope.server";
import db from "../db.server";
import { permShop } from "../staff/home-shop";
import { scopedDb } from "../orders/scoped-db.server";
import { crossStoreGraphql } from "../orders/cross-store.server";
import { listDamage, parseDamageParams, readDamageRemove, removeDamage } from "../orders/damage-items.server";
import { authenticate } from "../shopify.server";
import { refusal } from "../staff/permissions.server";
import { staffFromSession } from "../staff/staff.server";

const json = (cors, body, status = 200) => cors(Response.json(body, { status }));

// GET ?brand=&q=&page=&all=1: the Damage Item(s) list. Also answers the browser's OPTIONS preflight.
export const loader = async ({ request }) => {
  const { admin, session, cors } = await authenticate.admin(request);
  return json(cors, await listDamage(await scopedDb(db, session.shop), await crossStoreGraphql(db, session.shop, admin.graphql), session.shop, parseDamageParams(new URL(request.url).searchParams)));
};

// POST { remove: [ids] }: delete damage records and their photos. Verified staff only.
export const action = async ({ request }) => {
  const { admin, session, cors } = await authenticateRows(request);
  if (request.method !== "POST") return json(cors, { error: "method_not_allowed" }, 405);
  const staff = staffFromSession(session);
  if (!staff) return json(cors, { error: "staff_not_verified" }, 403);
  { const no = await refusal(db, permShop(session), staff, "damage_items"); if (no) return json(cors, no, 403); }
  let body;
  try {
    body = await request.json();
  } catch {
    return json(cors, { error: "bad_request" }, 400);
  }
  const read = readDamageRemove(body);
  if (read.error) return json(cors, { error: read.error }, 400);
  try {
    const done = await removeDamage(db, admin.graphql, session.shop, read.value);
    return done.ok ? json(cors, done) : json(cors, { error: done.error, message: done.message }, done.error === "not_found" ? 404 : 502);
  } catch (e) {
    return json(cors, { error: "shopify", message: e instanceof Error ? e.message : String(e) }, 502);
  }
};
