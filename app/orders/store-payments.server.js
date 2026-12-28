// Which payment methods mean "paid at the shop counter". An order paid with one of them, or rung up on Shopify's till (POS), is a store order.
// Staff edit the names on Settings > Shop payments; STORE_PAYMENT_STARTING is only what a shop starts with before anyone has saved its own.
const clip = (v, n) => String(v ?? "").slice(0, n);
export const STORE_PAYMENT_STARTING = ["PayByCardStore", "PayByCashStore", "Pay By Card Store", "Pay By Cash Store", "Pay_By_Card_Store", "Pay_By_Cash_Store", "cash"];
export const MAX_STORE_PAYMENTS = 30;
const squash = (s) => String(s ?? "").replace(/[\s_-]+/g, "").toLowerCase();

/** The saved names (a list of text), or the starting ones when none are saved. */
export function readStorePayments(value) {
  const list = Array.isArray(value) ? value.filter((v) => typeof v === "string").map((v) => clip(v, 60).trim()).filter(Boolean) : [];
  return list.length ? [...new Set(list)].slice(0, MAX_STORE_PAYMENTS) : [...STORE_PAYMENT_STARTING];
}

export const loadStorePayments = async (db, shop) => readStorePayments(typeof db.shopSetting?.findFirst === "function" ? (await db.shopSetting.findFirst({ where: { shop }, select: { storePaymentNames: true } }))?.storePaymentNames : null);

/** Saves the list. An empty list is allowed (no payment method counts as a store payment; only the till does). */
export async function saveStorePayments(db, shop, list, actor) {
  if (!Array.isArray(list) || list.length > MAX_STORE_PAYMENTS) return { ok: false, error: "bad_request" };
  const names = [...new Set(list.map((v) => clip(v, 60).trim()).filter(Boolean))];
  const who = { updatedById: actor?.id ?? null, updatedByName: actor?.name ?? null };
  // An empty saved list would read back as the starting names, so a "none" choice is kept as a marker no payment is called.
  const saved = names.length ? names : ["-"];
  await db.shopSetting.upsert({ where: { shop }, create: { shop, storePaymentNames: saved, ...who }, update: { storePaymentNames: saved, ...who } });
  return { ok: true };
}

/** Paid at the shop counter (one of the names, ignoring capitals, spaces, underscores and dashes) or rung up on Shopify's till (POS). */
export const isStoreOrder = (o, names = STORE_PAYMENT_STARTING) => {
  const gateway = squash(o?.gateway);
  return (gateway !== "" && names.some((n) => squash(n) === gateway)) || /^pos$/i.test(o?.sourceName ?? "");
};
