import { readProductInput } from "../orders/product-change";
import { changeProduct, listBrands, listRangeProducts, listRanges, searchVariants } from "../orders/product-change.server";
import { authenticate } from "../shopify.server";
import db from "../db.server";
import { refusal } from "../staff/permissions.server";
import { staffFromSession } from "../staff/staff.server";

const ID = /^\d{1,20}$/;

// GET ?brands=1: every brand. GET ?brand=X: that brand's ranges. GET ?brand=X&range=<collection id>: its products in that range.
// GET ?q=text: products (variants) matching the text. Also answers the browser's OPTIONS preflight.
export const loader = async ({ request }) => {
  const { admin, cors } = await authenticate.admin(request);
  try {
    const url = new URL(request.url);
    const brand = url.searchParams.get("brand");
    const range = url.searchParams.get("range");
    if (url.searchParams.get("brands")) return cors(Response.json({ brands: await listBrands(admin.graphql) }));
    if (brand && range) return cors(Response.json({ products: await listRangeProducts(admin.graphql, brand, range) }));
    if (brand) return cors(Response.json({ ranges: await listRanges(admin.graphql, brand) }));
    return cors(Response.json({ products: await searchVariants(admin.graphql, url.searchParams.get("q") ?? "") }));
  } catch (error) {
    console.error("Product lookup failed", error?.message ?? error);
    return cors(Response.json({ error: "shopify_unavailable" }, { status: 502 }));
  }
};

// POST { variantId, quantity, replaceLineItemId? }: add the product to the order (or swap it for a line) in one order edit.
// Shopify works out the new total and balance. Verified staff only. Returns the text for the history.
export const action = async ({ request, params }) => {
  const { session, admin, cors } = await authenticate.admin(request);
  const json = (body, status = 200) => cors(Response.json(body, { status }));
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const staff = staffFromSession(session);
  if (!staff) return json({ error: "staff_not_verified" }, 403);
  { const no = await refusal(db, session.shop, staff, "edit_orders"); if (no) return json(no, 403); }
  if (!ID.test(params.id ?? "")) return json({ error: "bad_request" }, 400);

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "bad_request" }, 400);
  }
  const read = readProductInput(body);
  if (read.error) return json({ error: read.error }, 400);

  try {
    const { from, to, lineId } = await changeProduct(admin.graphql, {
      orderId: `gid://shopify/Order/${params.id}`,
      ...read.value,
      note: `${read.value.replaceLineItemId ? "Product replaced" : "Product added"} by ${staff.name}`,
    });
    return json({ ok: true, from, to, lineId });
  } catch (error) {
    console.error(`Product change ${params.id} failed at ${error?.stage ?? "?"}`, error?.message ?? error);
    return json({ error: "shopify_rejected", message: error?.message ?? "Shopify refused the change" }, 422);
  }
};
