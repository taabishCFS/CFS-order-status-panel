// Refund Transactions report (legacy PLA/refundReport.php, Downloads menu). Three views over the refund list for the dates chosen:
//   data    one row per refund: order, amount, type, reason, notes, who and when, order total and brand;
//   reasons each refund reason with the amount refunded and how many (refunded ones only);
//   brands  each brand's sales in the dates, what was refunded on it and the refund as a percent of the sales.
// A refund is dated by when it was refunded, or (not refunded yet) when it was added. Removed requests are left out.
import REASONS from "../ui/refundReasons.json" with { type: "json" };

export const VIEWS = ["data", "reasons", "brands"];
export const PAY = ["all", "paid", "unpaid"];
const MAX_REFUNDS = 5000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const validDate = (d) => typeof d === "string" && DATE.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`));
const ukYesterday = () => new Date(Date.now() - 86400000).toLocaleDateString("en-CA", { timeZone: "Europe/London" });
const REASON_LABEL = new Map(REASONS.map((r) => [r.code, r.label]));
export const reasonLabel = (code) => REASON_LABEL.get(code) ?? String(code ?? "").replace(/(?<! )([A-Z])/g, " $1").trim();

/** Reads ?from=&to=&view=&pay=&reason=. The old page's default is yesterday. */
export function parseRefundReportParams(search, yesterday = ukYesterday()) {
  let from = validDate(search.get("from")) ? search.get("from") : yesterday;
  let to = validDate(search.get("to")) ? search.get("to") : yesterday;
  if (from > to) [from, to] = [to, from];
  const view = search.get("view");
  const pay = search.get("pay");
  return { from, to, view: VIEWS.includes(view) ? view : "data", pay: PAY.includes(pay) ? pay : "all", reason: (search.get("reason") ?? "").slice(0, 120) };
}

const dayOf = (d) => (d ? d.toISOString().slice(0, 10) : "");
const lineSale = (l) => l.priceMinor * l.quantity - (l.discountMinor ?? 0);
const paidOf = (r) => r.status === "done";

/** The brands a refund touched: its own lines when it names some, otherwise every line of the order. */
function brandsOf(refund, lines) {
  const mine = refund.lineIds?.length ? lines.filter((l) => refund.lineIds.includes(l.lineId)) : [];
  const use = mine.length ? mine : lines;
  return [...new Set(use.map((l) => l.vendor?.trim()).filter(Boolean))];
}

/** The brand that gets a refund's amount in the brand view: that of its dearest line (the old page's rule for orders with several). */
function mainBrand(refund, lines) {
  const mine = refund.lineIds?.length ? lines.filter((l) => refund.lineIds.includes(l.lineId)) : [];
  const use = (mine.length ? mine : lines).filter((l) => l.vendor?.trim());
  if (use.length === 0) return "Unmapped";
  return use.reduce((a, b) => (lineSale(b) > lineSale(a) ? b : a)).vendor.trim();
}

/** { view, from, to, rows?, reasons?, brands?, totals }. Pure: `refunds` carry `order`, and `linesOf` maps orderId to its lines. */
export function buildRefundReport(refunds, linesOf, sales, p) {
  const live = refunds.filter((r) => !r.removedAt);
  const picked = live.filter((r) => (p.pay === "paid" ? paidOf(r) : p.pay === "unpaid" ? !paidOf(r) : true));
  if (p.view === "reasons") {
    const by = new Map();
    for (const r of live.filter(paidOf)) {
      const row = by.get(r.reason) ?? { reason: r.reason, label: reasonLabel(r.reason), amountMinor: 0, count: 0 };
      row.amountMinor += r.amountMinor;
      row.count += 1;
      by.set(r.reason, row);
    }
    const reasons = [...by.values()].sort((a, b) => a.label.localeCompare(b.label));
    return { ...head(p), reasons, totals: { amountMinor: reasons.reduce((s, x) => s + x.amountMinor, 0), count: reasons.reduce((s, x) => s + x.count, 0) } };
  }
  if (p.view === "brands") {
    const by = new Map();
    for (const [brand, saleMinor] of sales) by.set(brand, { brand, saleMinor, refundMinor: 0, count: 0 });
    for (const r of live.filter(paidOf)) {
      const brand = mainBrand(r, linesOf.get(r.orderId) ?? []);
      const row = by.get(brand) ?? { brand, saleMinor: 0, refundMinor: 0, count: 0 };
      row.refundMinor += r.amountMinor;
      row.count += 1;
      by.set(brand, row);
    }
    const brands = [...by.values()].filter((b) => b.refundMinor > 0).map((b) => ({ ...b, percent: b.saleMinor > 0 ? Math.round((b.refundMinor / b.saleMinor) * 10000) / 100 : null })).sort((a, b) => b.refundMinor - a.refundMinor);
    return { ...head(p), brands, totals: { refundMinor: brands.reduce((s, x) => s + x.refundMinor, 0), saleMinor: brands.reduce((s, x) => s + x.saleMinor, 0), count: brands.reduce((s, x) => s + x.count, 0) } };
  }
  const rows = picked
    .filter((r) => !p.reason || r.reason === p.reason)
    .map((r) => ({
      id: r.id, orderId: r.orderId, orderName: String(r.orderName ?? "").replace(/^#/, ""), orderDate: dayOf(r.order?.createdAt), addedOn: dayOf(r.createdAt),
      payMode: r.order?.gateway ?? "", amountMinor: r.amountMinor, type: r.type === "full" ? "Full" : "Part", reason: r.reason, reasonLabel: reasonLabel(r.reason),
      notes: r.notes ?? "", refunded: paidOf(r), refundDate: dayOf(r.refundedAt), operator: r.createdByName ?? "", orderTotalMinor: r.order?.totalMinor ?? 0,
      brand: brandsOf(r, linesOf.get(r.orderId) ?? []).join(", "),
    }));
  return { ...head(p), rows, totals: { amountMinor: rows.reduce((s, x) => s + x.amountMinor, 0), count: rows.length } };
}
const head = (p) => ({ view: p.view, from: p.from, to: p.to, pay: p.pay, reason: p.reason });

export async function refundReport(db, shop, p) {
  const gte = new Date(`${p.from}T00:00:00.000Z`);
  const lte = new Date(`${p.to}T23:59:59.999Z`);
  const range = { gte, lte };
  const refunds = await db.refundRequest.findMany({
    where: { shop, removedAt: null, status: { in: ["requested", "done"] }, OR: [{ status: "done", refundedAt: range }, { status: "requested", createdAt: range }] },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: MAX_REFUNDS,
  });
  const ids = [...new Set(refunds.map((r) => r.orderId))];
  const [orders, lines] = await Promise.all([
    ids.length ? db.order.findMany({ where: { shop, orderId: { in: ids } }, select: { orderId: true, createdAt: true, gateway: true, totalMinor: true } }) : [],
    ids.length ? db.orderLine.findMany({ where: { shop, orderId: { in: ids } }, select: { orderId: true, lineId: true, vendor: true, priceMinor: true, quantity: true, discountMinor: true } }) : [],
  ]);
  const orderOf = new Map(orders.map((o) => [o.orderId, o]));
  const linesOf = new Map();
  for (const l of lines) linesOf.set(l.orderId, [...(linesOf.get(l.orderId) ?? []), l]);
  const sales = new Map();
  if (p.view === "brands") {
    const sold = await db.orderLine.findMany({ where: { shop, orderCreatedAt: range, orderArchived: false }, select: { vendor: true, priceMinor: true, quantity: true, discountMinor: true, lineStatusId: true } });
    for (const l of sold) {
      if (l.lineStatusId === 7) continue; // Cancelled
      const brand = l.vendor?.trim() || "Unmapped";
      sales.set(brand, (sales.get(brand) ?? 0) + lineSale(l));
    }
  }
  const data = buildRefundReport(refunds.map((r) => ({ ...r, order: orderOf.get(r.orderId) })), linesOf, sales, p);
  return { ...data, capped: refunds.length === MAX_REFUNDS, reasonChoices: REASONS.map((r) => ({ code: r.code, label: r.label })) };
}
