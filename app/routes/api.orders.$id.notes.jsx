import { authenticateOrder } from "../orders/order-scope.server";
import db from "../db.server";
import { addOrderNote, listOrderNotes, readNoteAdd, readNoteStage, stageNoteFile } from "../orders/order-notes.server";

import { staffFromSession } from "../staff/staff.server";

const ID = /^\d{1,20}$/;
const STATUS = { bad_request: 400, bad_type: 400, too_big: 400, too_long: 400, too_many_files: 400, no_file: 400, empty: 400, shopify: 502 };

// GET: this order's internal notes, oldest first. Also answers the browser's OPTIONS preflight.
export const loader = async ({ request, params }) => {
  const { admin, session, cors } = await authenticateOrder(request, params);
  if (!ID.test(params.id ?? "")) return cors(Response.json({ error: "bad_request" }, { status: 400 }));
  return cors(Response.json(await listOrderNotes(db, admin.graphql, session.shop, `gid://shopify/Order/${params.id}`)));
};

// POST { stage: { filename, mimeType, size } }: where to upload one file.
// POST { add: { text, files: [{ resourceUrl, filename, mimeType, size }] } }: save the note. Verified staff only.
export const action = async ({ request, params }) => {
  const { admin, session, cors } = await authenticateOrder(request, params);
  const json = (body, status = 200) => cors(Response.json(body, { status }));
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const staff = staffFromSession(session);
  if (!staff) return json({ error: "staff_not_verified" }, 403);
  if (!ID.test(params.id ?? "")) return json({ error: "bad_request" }, 400);
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "bad_request" }, 400);
  }
  const read = body?.stage ? readNoteStage(body.stage) : body?.add ? readNoteAdd(body.add) : { error: "bad_request" };
  if (read.error) return json({ error: read.error }, STATUS[read.error] ?? 400);
  try {
    const done = body.stage
      ? await stageNoteFile(admin.graphql, read.value)
      : await addOrderNote(db, admin.graphql, session.shop, `gid://shopify/Order/${params.id}`, read.value, staff);
    return done.ok ? json(done) : json({ error: done.error, message: done.message }, STATUS[done.error] ?? 400);
  } catch (e) {
    return json({ error: "shopify", message: e instanceof Error ? e.message : String(e) }, 502);
  }
};
