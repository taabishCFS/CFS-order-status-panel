// Add New Product for a configurator product (colours, handles, accessories on top of a size).
// The configurator prices the selection (never the browser). Shopify then carries the size at its own price, and the options as an extra
// item marked [cfg:<line id>:v1], exactly like a later "change options" (see app/configurator/apply.server.js). Staff cannot be given a
// price that the configurator did not work out.
import { ConfiguratorError } from "../configurator/client.server.js";
import { editOrder, loadOrderState, markerFor } from "./order-edit.server.js";

/** The configurator's price for the selection. Returns { ok: true, quote } or { ok: false, errors: [{ code, group?, choiceId? }] }. Other configurator trouble is thrown. */
export async function quoteNewLine({ call, shop, productId, variantId, choiceIds, quantities }) {
  try {
    const quote = await call({ shop, path: "/staff/quote", method: "POST", body: { productId, variantId, choiceIds, quantities } });
    return { ok: true, quote };
  } catch (error) {
    if (error instanceof ConfiguratorError && (error.status === 422 || error.status === 404)) {
      return { ok: false, errors: error.body?.errors?.length ? error.body.errors : [{ code: error.code }] };
    }
    throw error;
  }
}

/** "Colour: Alpine White Carcase and Front, Handles: Chrome x2" */
export const optionsText = (options) => options.map((o) => `${o.group}: ${o.label}${o.quantity > 1 ? ` x${o.quantity}` : ""}`).join(", ");

const defaultEdit = { editOrder, loadOrderState };

/**
 * After the product is on the order: save the configuration as version 1 of the new line and post the options' price as an extra item
 * (nothing to post when every choice is free). Returns { ok: true, deltaMinor } or { ok: false, message }: the product is then on the
 * order at its size price only, and the row is marked failed so it can be seen. percent is the order's discount percent (from the product add),
 * so the options get the same discount as the size. line = { productId, variantId, title, variantTitle } is saved with the options.
 */
export async function recordOptions({ db, graphql, staff, shop, orderId, lineItemId, quantity, quote, percent = 0, line = null, edit = defaultEdit }) {
  const options = quote.lines.map((l) => ({ group: l.group, label: l.label, cfsId: l.choiceId, assignmentId: l.assignmentId ?? null, quantity: l.quantity, cents: l.cents }));
  const deltaMinor = (quote.totalCents - quote.baseCents) * quantity;
  const base = {
    shop, orderId, lineItemId, version: 1, source: "staff_add",
    // `line` remembers what the line is, so the Configuration panel can list it later (the configurator never saw this line).
    configuration: { baseCents: quote.baseCents, unitCents: quote.totalCents, options, ...(line ? { line: { ...line, quantity } } : {}) },
    unitMinor: quote.totalCents, deltaMinor, reason: "Added with the product", actorId: staff.id, actorName: staff.name,
  };
  if (deltaMinor === 0) {
    await db.lineConfiguration.create({ data: { ...base, status: "applied", adjustment: null } });
    return { ok: true, deltaMinor };
  }
  const row = await db.lineConfiguration.create({ data: { ...base, status: "pending", adjustment: null } });
  try {
    const state = await edit.loadOrderState(graphql, orderId);
    const posted = await edit.editOrder(graphql, {
      orderId, lineItemId, lineQuantity: quantity, deltaMinor, currency: state.currency, marker: markerFor(lineItemId, 1), discountPercent: percent,
      title: `Configuration v1: ${optionsText(options)}`,
      note: `Options added with the product by ${staff.name}.`,
    });
    await db.lineConfiguration.update({ where: { id: row.id }, data: { status: "applied", adjustment: posted.adjustment } });
    return { ok: true, deltaMinor };
  } catch (error) {
    const message = error?.message ?? "Shopify refused the options' price";
    await db.lineConfiguration.update({ where: { id: row.id }, data: { status: "failed", adjustment: { error: message } } }).catch(() => {});
    return { ok: false, message };
  }
}
