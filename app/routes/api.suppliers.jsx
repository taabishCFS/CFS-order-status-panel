import db from "../db.server";
import { scopedDb } from "../orders/scoped-db.server";
import { permShop } from "../staff/home-shop";
import { importSuppliers, listSuppliers, saveSupplier } from "../orders/supplier-chase.server";
import { readContactInput } from "../orders/supplier-chase-rules";
import { authenticate } from "../shopify.server";
import { refusal } from "../staff/permissions.server";
import { staffFromSession } from "../staff/staff.server";

// GET: every brand with its supplier email, copy address and "ordered by hand" flag.
// POST { brand, email, cc, handOrdered }: save one brand's details. POST { rows: [{ line, brand, email, cc, process, address }] }: a whole spreadsheet at once. Verified staff only.
// This loader also answers the browser's OPTIONS preflight.
export const loader = async ({ request }) => {
  const { session, cors } = await authenticate.admin(request);
  return cors(Response.json({ suppliers: await listSuppliers(await scopedDb(db, session.shop), session.shop) }));
};

export const action = async ({ request }) => {
  const { session, cors } = await authenticate.admin(request);
  const json = (body, status = 200) => cors(Response.json(body, { status }));
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const staff = staffFromSession(session);
  if (!staff) return json({ error: "staff_not_verified" }, 403);
  { const no = await refusal(db, permShop(session), staff, "process_order"); if (no) return json(no, 403); }
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "bad_request" }, 400);
  }
  if (Array.isArray(body?.rows)) {
    const imported = await importSuppliers(db, session.shop, body.rows, staff);
    return imported.ok ? json(imported) : json({ error: imported.error }, 400);
  }
  const read = readContactInput(body);
  if (read.error) return json({ error: read.error }, 400);
  await saveSupplier(db, session.shop, read.value, staff);
  return json({ ok: true });
};
