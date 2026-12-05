// The supplier discount steps of the old Pay To Supplier page (calcFinalSupplierCost): regular, then pre-payment on what is left, then
// collection on what is left. A step at 0 is skipped. Percentages are held in hundredths (5.5% = 550).
export const MAX_DISCOUNT_HUNDREDTHS = 5000; // the old Brand form limits each box to 0-50

/** The cost after the brand's discounts, in minor units (pence). null stays null. */
export function discountedMinor(baseMinor, { regular = 0, prepayment = 0, collection = 0 } = {}) {
  if (baseMinor == null) return null;
  let cost = baseMinor;
  for (const h of [regular, prepayment, collection]) if (h > 0) cost -= (cost * h) / 10000;
  return Math.round(cost);
}

/** "5.5", "5.5%", "" -> hundredths (550, 550, 0); anything else (negative, over 50, 3+ decimals, text) -> undefined. */
export function percentToHundredths(value) {
  const text = String(value ?? "").trim().replace(/%$/, "").trim();
  if (text === "") return 0;
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(text)) return undefined;
  const h = Math.round(Number(text) * 100);
  return h <= MAX_DISCOUNT_HUNDREDTHS ? h : undefined;
}

/** 550 -> "5.5", 0 -> "" (the box is left empty when there is no discount). */
export const hundredthsToText = (h) => (h > 0 ? String(h / 100) : "");
