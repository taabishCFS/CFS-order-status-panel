// The discount percent already on an order, so a line added or changed later gets the same percent.
const toMinor = (amount) => Math.round(Number(amount) * 100);

/**
 * The discount percent already on the order: what the discounted items were discounted by, over what they cost before any discount, to two
 * decimals. Items with no discount (a product added later, or one that was never discounted) do not water it down. Delivery and
 * configuration lines and any item whose quantity was edited (its discount no longer matches) are left out. 0 when there is none.
 */
export function orderDiscountPercent(lines) {
  let gross = 0;
  let discount = 0;
  for (const l of lines) {
    if (l.currentQuantity < 1 || l.currentQuantity !== l.quantity || /\[(svc:[a-z_]+|cfg:\d+:v\d+)\]/.test(l.title)) continue;
    const off = (l.discountAllocations ?? []).reduce((sum, a) => sum + toMinor(a.allocatedAmountSet.shopMoney.amount), 0);
    if (off <= 0) continue;
    gross += toMinor(l.originalUnitPriceSet.shopMoney.amount) * l.currentQuantity;
    discount += off;
  }
  if (gross <= 0) return 0;
  return Math.min(100, Math.round((discount / gross) * 10000) / 100);
}

