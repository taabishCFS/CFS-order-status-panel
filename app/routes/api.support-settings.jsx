import db from "../db.server";
import { permShop } from "../staff/home-shop";
import { refusal } from "../staff/permissions.server";
import { staffFromSession } from "../staff/staff.server";
import { authenticate } from "../shopify.server";
import { parseEmailList } from "../settings/notify-emails.server";
import { addDepartment, addMailbox, addRule, getSupportSettings, removeRule, saveDepartment, saveMailbox, saveTicketAlert } from "../support/tickets.server";

const json = (cors, body, status = 200) => cors(Response.json(body, { status }));

// GET: the mailboxes and departments.
export const loader = async ({ request }) => {
  const { session, cors } = await authenticate.admin(request);
  return json(cors, await getSupportSettings(db, session.shop));
};

// POST { department: { id, keywords, staffIds, active } }, { mailbox: { id, name, defaultDepartment, active } }, { rule: { kind, pattern, note } } or { removeRule: id }. Managers of support only.
export const action = async ({ request }) => {
  const { session, cors } = await authenticate.admin(request);
  if (request.method !== "POST") return json(cors, { error: "method_not_allowed" }, 405);
  const staff = staffFromSession(session);
  if (!staff) return json(cors, { error: "staff_not_verified" }, 403);
  { const no = await refusal(db, permShop(session), staff, "support_manage"); if (no) return json(cors, no, 403); }
  let body;
  try { body = await request.json(); } catch { return json(cors, { error: "bad_request" }, 400); }
  const res = body?.department ? await saveDepartment(db, session.shop, body.department)
    : body?.mailbox ? await saveMailbox(db, session.shop, body.mailbox)
    : body?.newDepartment ? await addDepartment(db, session.shop, body.newDepartment)
    : body?.newMailbox ? await addMailbox(db, session.shop, body.newMailbox)
    : typeof body?.alertTo === "string" ? await saveTicketAlert(db, session.shop, body.alertTo, staff, parseEmailList)
    : body?.rule ? await addRule(db, session.shop, body.rule, staff)
    : body?.removeRule ? await removeRule(db, session.shop, body.removeRule)
    : { ok: false, error: "bad_request" };
  return res.ok ? json(cors, { ok: true }) : json(cors, { error: res.error }, 400);
};
