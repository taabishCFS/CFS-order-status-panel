import { authenticateRows } from "../orders/order-scope.server";
import db from "../db.server";
import { permShop } from "../staff/home-shop";
import { scopedDb } from "../orders/scoped-db.server";
import { crossStoreGraphql } from "../orders/cross-store.server";
import { changeCredit, listCredits, parseCreditParams, readCreditChange } from "../orders/credit-notes.server";
import { authenticate } from "../shopify.server";
import { refusal } from "../staff/permissions.server";
import { staffFromSession } from "../staff/staff.server";

const json = (cors, body, status = 200) => cors(Response.json(body, { status }));

// GET ?brand=&status=&q=&page=&all=1: the Credit Note list. Also answers the browser's OPTIONS preflight.
export const loader = async ({ request }) => {
  const { admin, session, cors } = await authenticate.admin(request);
  return json(cors, await listCredits(await scopedDb(db, session.shop), await crossStoreGraphql(db, session.shop, admin.graphql), session.shop, parseCreditParams(new URL(request.url).searchParams)));
};

// POST { id, amount } | { received: [ids] } | { used: id, value }: change a credit note. Verified staff only.
export const action = async ({ request }) => {
  const { session, cors } = await authenticateRows(request);
  if (request.method !== "POST") return json(cors, { error: "method_not_allowed" }, 405);
  const staff = staffFromSession(session);
  if (!staff) return json(cors, { error: "staff_not_verified" }, 403);
  { const no = await refusal(db, permShop(session), staff, "credit_notes"); if (no) return json(cors, no, 403); }
  let body;
  try {
    body = await request.json();
  } catch {
    return json(cors, { error: "bad_request" }, 400);
  }
  const read = readCreditChange(body);
  if (read.error) return json(cors, { error: read.error }, 400);
  const done = await changeCredit(db, session.shop, read.value, staff);
  return done.ok ? json(cors, done) : json(cors, { error: done.error }, 404);
};
