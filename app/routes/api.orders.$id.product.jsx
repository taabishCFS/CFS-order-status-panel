import { authenticateOrder } from "../orders/order-scope.server";
import { readProductInput } from "../orders/product-change";
import { callConfigurator, ConfiguratorError } from "../configurator/client.server";
import { optionsText, quoteNewLine, recordOptions } from "../orders/add-configured.server";
import { setLeadTimeDates } from "../orders/lead-time.server";
import { changeProduct, listBrands, listRangeProducts, listRanges, searchVariants, variantProduct } from "../orders/product-change.server";
import { authenticate } from "../shopify.server";
import db from "../db.server";
import { permShop } from "../staff/home-shop";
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
  const { session, admin, cors } = await authenticateOrder(request, params);
  const json = (body, status = 200) => cors(Response.json(body, { status }));
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const staff = staffFromSession(session);
  if (!staff) return json({ error: "staff_not_verified" }, 403);
  { const no = await refusal(db, permShop(session), staff, "edit_orders"); if (no) return json(no, 403); }
  if (!ID.test(params.id ?? "")) return json({ error: "bad_request" }, 400);

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "bad_request" }, 400);
  }
  const read = readProductInput(body);
  if (read.error) return json({ error: read.error }, 400);

  const orderId = `gid://shopify/Order/${params.id}`;
  const { configured, ...change } = read.value;
  try {
    // A configurator product is priced first, by the configurator, so a refused combination never touches the order.
    let quote = null;
    let product = null;
    if (configured) {
      product = await variantProduct(admin.graphql, change.variantId);
      if (!product) return json({ error: "bad_product" }, 400);
      const priced = await quoteNewLine({
        call: (req) => callConfigurator(req), shop: session.shop, productId: product.productId, variantId: change.variantId.split("/").at(-1),
        choiceIds: configured.choiceIds, quantities: configured.quantities,
      });
      if (!priced.ok) return json({ error: "choices_refused", errors: priced.errors }, 422);
      quote = priced.quote;
    }
    const { from, to, lineId, percent, title, variantTitle } = await changeProduct(admin.graphql, {
      orderId,
      ...change,
      note: `${change.replaceLineItemId ? "Product replaced" : "Product added"} by ${staff.name}`,
    });
    // The new item's expected date comes from its product's delivery time, counted from today (the old checkout did this for every item). Failing to
    // set it never undoes the product that is already on the order.
    if (lineId) await setLeadTimeDates(db, { shop: session.shop, graphql: admin.graphql, orderId, onlyLineIds: [lineId], from: new Date().toISOString() }).catch((e) => console.error(`Product add ${params.id}: expected date not set`, e?.message ?? e));
    if (!quote) return json({ ok: true, from, to, lineId });
    const text = optionsText(quote.lines.map((l) => ({ group: l.group, label: l.label, quantity: l.quantity })));
    if (!lineId) return json({ ok: true, from, to: `${to} (${text || "no options"})`, lineId, warning: "The product was added, but its line could not be found to attach the options' price. Check the order total." });
    const posted = await recordOptions({ db, graphql: admin.graphql, staff, shop: session.shop, orderId, lineItemId: lineId, quantity: change.quantity, quote, percent, line: { productId: product.productId, variantId: change.variantId.split("/").at(-1), title, variantTitle } });
    return json({
      ok: true, from, to: `${to}${text ? `; options: ${text}` : ""}`, lineId,
      ...(posted.ok ? { optionsMinor: posted.deltaMinor } : { warning: `The product was added at its size price, but the options' price was not added to the order (${posted.message}). Add it by hand or change the options.` }),
    });
  } catch (error) {
    if (error instanceof ConfiguratorError) {
      console.error("Product add: configurator call failed", error.status, error.code);
      return json({ error: "configurator_unavailable", code: error.code }, 502);
    }
    console.error(`Product change ${params.id} failed at ${error?.stage ?? "?"}`, error?.message ?? error);
    return json({ error: "shopify_rejected", message: error?.message ?? "Shopify refused the change" }, 422);
  }
};
