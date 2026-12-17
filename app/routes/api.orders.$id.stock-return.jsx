import { authenticateOrder } from "../orders/order-scope.server";
import db from "../db.server";
import { readStockReturn } from "../orders/stock-return.rules.js";
import { recordReturnedStock } from "../orders/stock-return.server.js";
import { authenticate } from "../shopify.server";
import { staffFromSession } from "../staff/staff.server";

const ID = /^\d{1,20}$/;

export const loader = async ({ request }) => {
  const { cors } = await authenticate.admin(request);
  return cors(Response.json({ error: "method_not_allowed" }, { status: 405 }));
};

// POST { action: "FS" | "SBTS" | "DISP" | "SCRAP", lineIds, statusId, remarks, warehouseCode, rma, creditFoc }: put the goods of these lines in the stock list.
// The order page calls it just before saving the status and does not save the status if this fails. Verified staff only.
export const action = async ({ request, params }) => {
  const { session, cors } = await authenticateOrder(request, params);
  const json = (body, status = 200) => cors(Response.json(body, { status }));
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const staff = staffFromSession(session);
  if (!staff) return json({ error: "staff_not_verified" }, 403);
  if (!ID.test(params.id ?? "")) return json({ error: "bad_request" }, 400);
  let body;
  try { body = await request.json(); } catch { return json({ error: "bad_request" }, 400); }
  const read = readStockReturn(body);
  if (!read.ok) return json({ error: read.error }, 400);
  try {
    const result = await recordReturnedStock(db, { shop: session.shop, orderId: `gid://shopify/Order/${params.id}`, request: read.value, actor: staff });
    return result.ok ? json(result) : json(result, result.error === "no_order" || result.error === "no_lines" ? 404 : 422);
  } catch (e) {
    console.error("Stock return failed", e?.message ?? e);
    return json({ error: "stock_failed" }, 500);
  }
};
