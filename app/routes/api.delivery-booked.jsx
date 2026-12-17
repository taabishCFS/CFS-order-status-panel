import { authenticateRows } from "../orders/order-scope.server";
import db from "../db.server";
import { permShop } from "../staff/home-shop";
import { scopedDb } from "../orders/scoped-db.server";
import { withMessage } from "../delivery/error-messages";
import { parseBookedParams, readBookedRequest } from "../delivery/booked-delivery-rules";
import { listBooked, saveDrops } from "../delivery/booked-delivery.server";
import { bulkReschedule } from "../delivery/bulk-delivery.server";
import { markCompleted } from "../delivery/mark-completed.server";
import { readMailConfig } from "../email/config.server";
import { runEmailTick } from "../email/worker.server";
import { listBrands } from "../orders/list-query.server";
import { authenticate } from "../shopify.server";
import { refusal } from "../staff/permissions.server";
import { staffFromSession } from "../staff/staff.server";

const STATUS = { no_lines: 404, not_booked: 409, drop_limit: 422, bad_drop: 422 };
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Europe/London" });

// GET ?from=&to=&brand=&q=: the Delivery Booked page (runs of one day, van and driver) and the brands for the filter.
// POST { action: drops | reschedule, ... }: save New Drop numbers for a run, or clear bookings. Needs a verified staff member with the Book Delivery permission.
// This loader also answers the browser's OPTIONS preflight.
export const loader = async ({ request }) => {
  const { session, cors } = await authenticate.admin(request);
  const params = parseBookedParams(new URL(request.url).searchParams, today());
  const [list, brands] = await Promise.all([listBooked(await scopedDb(db, session.shop), session.shop, params), listBrands(await scopedDb(db, session.shop), session.shop)]);
  return cors(Response.json({ ...list, from: params.from, to: params.to, brands }));
};

export const action = async ({ request }) => {
  const { session, admin, cors } = await authenticateRows(request);
  const json = (body, status = 200) => cors(Response.json(withMessage(body), { status }));
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const staff = staffFromSession(session);
  if (!staff) return json({ error: "staff_not_verified" }, 403);
  { const no = await refusal(db, permShop(session), staff, "book_delivery"); if (no) return json(no, 403); }
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "bad_request" }, 400);
  }
  const read = readBookedRequest(body);
  if (read.error) return json({ error: read.error }, STATUS[read.error] ?? 400);
  const shop = session.shop;
  if (read.value.action === "complete") {
    // Status Completed on the ticked lines, with the customer email only when asked. Any verified staff member may do this, like any status change.
    const done = await markCompleted(db, { shop, graphql: admin.graphql, lineIds: read.value.lineIds, email: read.value.email, actor: { id: staff.id, name: staff.name, source: "staff-member" }, config: readMailConfig(process.env) });
    if (!done.ok) return json({ error: done.code }, STATUS[done.code] ?? 400);
    if (read.value.email) void runEmailTick({ db }).catch((error) => console.error("Email send pass failed", error?.message ?? error));
    return json(done);
  }
  const result = read.value.action === "drops"
    ? await saveDrops(db, { shop, request: read.value, actor: staff })
    : await bulkReschedule(db, { shop, request: read.value, actor: staff });
  return result.ok ? json(result) : json({ error: result.code }, STATUS[result.code] ?? 400);
};
