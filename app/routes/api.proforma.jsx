import db from "../db.server";
import { permShop } from "../staff/home-shop";
import { readNoteStage, stageNoteFile } from "../orders/order-notes.server";
import { addProforma, readProformaAdd } from "../orders/proforma.server";
import { storeScope } from "../orders/store-scope.server";
import { authenticate } from "../shopify.server";
import { refusal } from "../staff/permissions.server";
import { staffFromSession } from "../staff/staff.server";

const STATUS = { bad_request: 400, bad_type: 400, too_big: 400, no_file: 400, nothing_picked: 400, nothing_found: 404, shopify: 502 };

// POST { stage: { filename, mimeType, size } }: where to upload the file.
// POST { add: { file: { resourceUrl, filename, mimeType, size }, lineIds?, orderIds? } }: link the uploaded file to the picked lines and orders.
// Staff who may pay suppliers only. The loader answers the browser's OPTIONS preflight.
export const loader = async ({ request }) => {
  const { cors } = await authenticate.admin(request);
  return cors(Response.json({ error: "method_not_allowed" }, { status: 405 }));
};

export const action = async ({ request }) => {
  const { admin, session, cors } = await authenticate.admin(request);
  const json = (body, status = 200) => cors(Response.json(body, { status }));
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const staff = staffFromSession(session);
  if (!staff) return json({ error: "staff_not_verified" }, 403);
  { const no = await refusal(db, permShop(session), staff, "pay_suppliers"); if (no) return json(no, 403); }
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "bad_request" }, 400);
  }
  const read = body?.stage ? readNoteStage(body.stage) : body?.add ? readProformaAdd(body.add) : { error: "bad_request" };
  if (read.error) return json({ error: read.error }, STATUS[read.error] ?? 400);
  try {
    const done = body.stage ? await stageNoteFile(admin.graphql, read.value) : await addProforma(db, admin.graphql, session.shop, read.value, staff, (await storeScope(db, session.shop)).shops);
    return done.ok ? json(done) : json({ error: done.error, message: done.message }, STATUS[done.error] ?? 400);
  } catch (e) {
    return json({ error: "shopify", message: e instanceof Error ? e.message : String(e) }, 502);
  }
};
