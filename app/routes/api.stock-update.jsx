import db from "../db.server";
import { readListRows } from "../stock/stock-rules.js";
import { listRuns, loadStockSettings, previewStock, saveStockSettings, startStockRun } from "../stock/stock-run.server.js";
import { permShop } from "../staff/home-shop";
import { authenticate, unauthenticated } from "../shopify.server";
import { refusal } from "../staff/permissions.server";
import { staffFromSession } from "../staff/staff.server";

const json = (cors, body, status = 200) => cors(Response.json(body, { status }));
const MAX_LIST_ROWS = 50000;
// The stock list as the page read it: one object per row, keyed by the file's headings.
const readList = (part) => {
  if (!part) return { rows: [] };
  if (!Array.isArray(part.records) || !part.records.length) return { error: "The stock list has no rows." };
  if (part.records.length > MAX_LIST_ROWS) return { error: `The stock list has more than ${MAX_LIST_ROWS} rows.` };
  const { rows } = readListRows(part.records);
  return rows.length ? { rows } : { error: "No row of the stock list has a Product code. Check the headings (Product code, on hand, Next Available Date, inOutStock)." };
};
const getAdmin = async (shop) => (await unauthenticated.admin(shop)).admin;

// GET: the settings (switch, stores) and the latest runs. This loader also answers the browser's OPTIONS preflight.
export const loader = async ({ request }) => {
  const { session, cors } = await authenticate.admin(request);
  const [settings, runs] = await Promise.all([loadStockSettings(db, session.shop), listRuns(db, session.shop)]);
  return json(cors, { ...settings, runs });
};

// POST { settings: { on, targets } } | { preview: { supplierId, rows } } | { start: { supplierId, rows } }. Verified staff with the "stock" permission only.
export const action = async ({ request }) => {
  const { session, cors } = await authenticate.admin(request);
  if (request.method !== "POST") return json(cors, { error: "method_not_allowed" }, 405);
  const staff = staffFromSession(session);
  if (!staff) return json(cors, { error: "staff_not_verified" }, 403);
  { const no = await refusal(db, permShop(session), staff, "stock"); if (no) return json(cors, no, 403); }
  let body;
  try { body = await request.json(); } catch { return json(cors, { error: "bad_request" }, 400); }
  const fail = (done) => json(cors, { error: done.error, message: done.message }, done.error === "not_found" ? 404 : done.error === "switched_off" ? 409 : 400);
  if (body?.settings) { const done = await saveStockSettings(db, session.shop, body.settings, staff); return done.ok ? json(cors, done) : fail(done); }
  const list = readList(body?.preview ?? body?.start);
  if (list.error) return json(cors, { error: "bad_request", message: list.error }, 400);
  if (body?.preview) { const done = await previewStock(db, session.shop, { supplierId: body.preview.supplierId, rows: list.rows, getAdmin }); return done.ok ? json(cors, done) : fail(done); }
  if (body?.start) { const done = await startStockRun(db, session.shop, { supplierId: body.start.supplierId, rows: list.rows, getAdmin, actor: staff }); return done.ok ? json(cors, done) : fail(done); }
  return json(cors, { error: "bad_request" }, 400);
};
