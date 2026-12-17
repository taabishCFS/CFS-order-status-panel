import db from "../db.server";
import { scopedDb } from "../orders/scoped-db.server";
import { permShop } from "../staff/home-shop";
import { GROUPS, VIEWS, addFreeStock, deleteFreeStock, importFreeStock, listFreeStock, markCollected, removeFreeStockMany, updateFreeStock } from "../orders/free-stock.server";
import { authenticate } from "../shopify.server";
import { allocateToOrderNo } from "../orders/free-stock-allocation.server";
import { refusal } from "../staff/permissions.server";
import { staffFromSession } from "../staff/staff.server";

const json = (cors, body, status = 200) => cors(Response.json(body, { status }));

// GET ?search=&view=available|used|all&type=&group=free|other&brand=&page=: one page of the free stock list. Also answers the browser's OPTIONS preflight.
export const loader = async ({ request }) => {
  const { session, cors } = await authenticate.admin(request);
  const q = new URL(request.url).searchParams;
  const view = VIEWS.includes(q.get("view")) ? q.get("view") : "available";
  return json(cors, await listFreeStock(await scopedDb(db, session.shop), session.shop, { search: q.get("search") ?? "", view, itemType: q.get("type") ?? "", group: GROUPS.includes(q.get("group")) ? q.get("group") : "", brand: q.get("brand") ?? "", collection: q.get("collection") ?? "", status: q.get("status") ?? "", creditFoc: q.get("creditFoc") ?? "", qty: q.get("qty") ?? "", page: q.get("page") ?? 1 }));
};

// POST { item: { brand, productCode, qty, ... } } adds one record. POST { id, item } corrects a record. POST { id, remove: true } deletes it.
// POST { rows: [{ line, ... }] } imports a spreadsheet. POST { ids, collected: true|false } marks items collected. POST { ids, removeMany: true } moves several to Inactive. POST { ids, active: true } puts them back. POST { id, allocate: { orderNo, qty } } gives stock to an order (the old ALLOCATE).
// Verified staff only.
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
  if (Array.isArray(body?.ids)) {
    const done = body.removeMany === true ? await removeFreeStockMany(db, session.shop, body.ids) : body.active === true ? await removeFreeStockMany(db, session.shop, body.ids, true) : await markCollected(db, session.shop, body.ids, body.collected);
    return done.ok ? json(cors, done) : json(cors, { error: done.error }, 400);
  }
  if (Array.isArray(body?.rows)) {
    const imported = await importFreeStock(db, session.shop, body.rows, staff);
    return imported.ok ? json(cors, imported) : json(cors, { error: imported.error }, 400);
  }
  if (typeof body?.id === "string" && body.allocate && typeof body.allocate === "object") {
    const done = await allocateToOrderNo(db, { shop: session.shop, orderNo: body.allocate.orderNo, freeStockId: body.id, qty: Number(body.allocate.qty), actor: staff });
    return done.ok ? json(cors, done) : json(cors, { error: done.error }, 400);
  }
  if (typeof body?.id === "string") {
    const done = body.remove === true ? await deleteFreeStock(db, session.shop, body.id) : await updateFreeStock(db, session.shop, body.id, body.item);
    if (done.ok) return json(cors, { ok: true });
    return json(cors, { error: done.error, message: done.message }, done.error === "not_found" ? 404 : done.error === "allocated" ? 409 : 400);
  }
  const added = await addFreeStock(db, session.shop, body?.item, staff);
  return added.ok ? json(cors, { ok: true, id: added.id }) : json(cors, { error: added.error, message: added.message }, 400);
};
