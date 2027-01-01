import db from "../db.server";
import { dateLog, importMaster, listMaster, saveMaster, saveReminderMonths } from "../orders/supplier-master.server.js";
import { permShop } from "../staff/home-shop";
import { authenticate } from "../shopify.server";
import { refusal } from "../staff/permissions.server";
import { staffFromSession } from "../staff/staff.server";

const json = (cors, body, status = 200) => cors(Response.json(body, { status }));

// GET: every supplier with its dates ({ rows, months, vendors }). GET ?log=<id>: the changes to that supplier's dates.
// This loader also answers the browser's OPTIONS preflight.
export const loader = async ({ request }) => {
  const { session, cors } = await authenticate.admin(request);
  const log = new URL(request.url).searchParams.get("log");
  if (log) return json(cors, { log: await dateLog(db, session.shop, log) });
  return json(cors, await listMaster(db, session.shop));
};

// POST { save: { id?, name, ... } }: change or add one supplier. POST { rows: [...] }: a whole master sheet. POST { months }: the reminder gap. Verified staff only.
export const action = async ({ request }) => {
  const { session, cors } = await authenticate.admin(request);
  if (request.method !== "POST") return json(cors, { error: "method_not_allowed" }, 405);
  const staff = staffFromSession(session);
  if (!staff) return json(cors, { error: "staff_not_verified" }, 403);
  { const no = await refusal(db, permShop(session), staff, "process_order"); if (no) return json(cors, no, 403); }
  let body;
  try { body = await request.json(); } catch { return json(cors, { error: "bad_request" }, 400); }
  if (body?.save) {
    const done = await saveMaster(db, session.shop, body.save.id ?? null, body.save, staff);
    return done.ok ? json(cors, done) : json(cors, { error: done.error, message: done.message }, done.error === "not_found" ? 404 : 400);
  }
  if (Array.isArray(body?.rows)) {
    const done = await importMaster(db, session.shop, body.rows, staff);
    return done.ok ? json(cors, done) : json(cors, { error: done.error }, 400);
  }
  if (body?.months !== undefined) {
    const done = await saveReminderMonths(db, session.shop, body.months, staff);
    return done.ok ? json(cors, done) : json(cors, { error: done.error, message: done.message }, 400);
  }
  return json(cors, { error: "bad_request" }, 400);
};
