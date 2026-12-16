// Add New Product: the request a staff member sends to add a product to an order, or swap it for an existing line.
const VARIANT = /^gid:\/\/shopify\/ProductVariant\/\d{1,20}$/;
const LINE = /^gid:\/\/shopify\/LineItem\/\d{1,20}$/;
export const MAX_QTY = 24; // the legacy Qty list stops at 24

/** body: { variantId, quantity, replaceLineItemId?, configured? } -> { value } or { error }. */
export function readProductInput(body) {
  if (!body || typeof body !== "object") return { error: "bad_request" };
  if (typeof body.variantId !== "string" || !VARIANT.test(body.variantId)) return { error: "bad_product" };
  const quantity = Number(body.quantity);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QTY) return { error: "bad_quantity" };
  const replace = body.replaceLineItemId;
  if (replace !== undefined && replace !== null && replace !== "" && (typeof replace !== "string" || !LINE.test(replace))) return { error: "bad_line" };
  const configured = readConfigured(body);
  if (configured.error) return { error: configured.error };
  return { value: { variantId: body.variantId, quantity, replaceLineItemId: replace || null, ...(configured.value ? { configured: configured.value } : {}) } };
}

const CHOICE_ID = /^[\w-]{1,64}$/;
const MAX_CHOICES = 60;

/** body.configured = { choiceIds: [..], quantities: { id: n } } when the product is a configurator product. Returns { value } (value undefined for an ordinary product) or { error }. */
function readConfigured(body) {
  const c = body.configured;
  if (c === undefined || c === null) return {};
  if (typeof c !== "object" || Array.isArray(c) || !Array.isArray(c.choiceIds) || c.choiceIds.length > MAX_CHOICES) return { error: "bad_choices" };
  if (!c.choiceIds.every((id) => typeof id === "string" && CHOICE_ID.test(id)) || new Set(c.choiceIds).size !== c.choiceIds.length) return { error: "bad_choices" };
  const quantities = c.quantities ?? {};
  if (typeof quantities !== "object" || Array.isArray(quantities)) return { error: "bad_choices" };
  for (const [id, n] of Object.entries(quantities)) {
    if (!c.choiceIds.includes(id) || !Number.isInteger(n) || n < 1 || n > 999) return { error: "bad_choices" };
  }
  return { value: { choiceIds: c.choiceIds, quantities } };
}

const pounds = (minor) => `£${(minor / 100).toFixed(2)}`;

/** "Oslo Sideboard (Oak) x 2 = £239.98" for the history. */
export const lineText = ({ title, variantTitle, quantity, totalMinor }) =>
  `${title}${variantTitle && variantTitle !== "Default Title" ? ` (${variantTitle})` : ""} x ${quantity} = ${pounds(totalMinor)}`;
