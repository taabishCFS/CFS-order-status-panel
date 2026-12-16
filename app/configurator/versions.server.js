// Saved configuration versions of an order's configured lines.
// Version 1 is copied from the configurator the first time a line is read; later versions are staff changes.
import { ConfiguratorError } from "./client.server";
import { loadOrderState } from "../orders/order-edit.server";

const summary = (row) => ({
  version: row.version,
  source: row.source,
  status: row.status,
  configuration: row.configuration,
  unitMinor: row.unitMinor,
  deltaMinor: row.deltaMinor,
  reason: row.reason ?? null,
  actorId: row.actorId ?? null,
  actorName: row.actorName ?? null,
  createdAt: row.createdAt,
});

/**
 * call({ shop, path }) asks the configurator (signed for the shop).
 * Returns { lines: [...] } or { lines: [], reason: "no_snapshot" }. Other configurator errors are thrown.
 */
export async function currentConfiguration(db, call, { shop, orderId, graphql = null }) {
  let order;
  let noSnapshot = false;
  try {
    order = await call({ shop, path: `/staff/order-lines?order=${orderId}` });
  } catch (error) {
    if (!(error instanceof ConfiguratorError && error.status === 404 && error.code === "no_snapshot")) throw error;
    // An order with no checkout record can still hold lines staff added with options.
    order = { lines: [] };
    noSnapshot = true;
  }

  for (const line of order.lines) {
    if (!line.configuration || (!line.editable && line.reason === "not_configured")) continue;
    await db.lineConfiguration.upsert({
      where: { shop_lineItemId_version: { shop, lineItemId: line.lineItemId, version: 1 } },
      create: {
        shop,
        orderId,
        lineItemId: line.lineItemId,
        version: 1,
        source: "original",
        configuration: line.configuration,
        unitMinor: line.unitCents,
        deltaMinor: 0,
        status: "applied",
      },
      update: {},
    });
  }

  const rows = await db.lineConfiguration.findMany({ where: { shop, orderId }, orderBy: { version: "asc" } });

  const lines = order.lines.map((line) => {
    const mine = rows.filter((r) => r.lineItemId === line.lineItemId);
    const current = mine.filter((r) => r.status === "applied").at(-1) ?? null;
    const pending = mine.some((r) => r.status === "pending");
    const base = {
      lineItemId: line.lineItemId,
      productId: line.productId,
      variantId: line.variantId,
      title: line.title,
      variantTitle: line.variantTitle,
      quantity: line.quantity,
      version: current?.version ?? null,
      configuration: current?.configuration ?? null,
      unitMinor: current?.unitMinor ?? line.unitCents,
      history: mine.map(summary),
    };
    if (line.editable && pending) return { ...base, editable: false, reason: "change_pending" };
    return line.editable ? { ...base, editable: true } : { ...base, editable: false, reason: line.reason };
  });
  const all = [...lines, ...(await staffAddedLines({ rows, known: new Set(lines.map((l) => l.lineItemId)), graphql, orderId }))];
  return noSnapshot && all.length === 0 ? { lines: [], reason: "no_snapshot" } : { lines: all };
}

/**
 * Lines staff added with options (Add New Product): the configurator's own checkout record never saw them, so they are listed from the
 * rows saved when they were added. The row remembers what the line is. A line that is no longer live (replaced or removed) is left out;
 * without Shopify to ask, none are listed.
 */
async function staffAddedLines({ rows, known, graphql, orderId }) {
  const firsts = rows.filter((r) => r.version === 1 && r.source === "staff_add" && !known.has(r.lineItemId) && r.configuration?.line);
  if (!firsts.length || !graphql) return [];
  let state;
  try {
    state = await loadOrderState(graphql, orderId);
  } catch (error) {
    console.error("Configuration: could not read the order for staff-added lines", error?.message);
    return [];
  }
  const out = [];
  for (const first of firsts) {
    const live = state.lines[first.lineItemId];
    if (!live || live.currentQuantity < 1) continue;
    const meta = first.configuration.line;
    const mine = rows.filter((r) => r.lineItemId === first.lineItemId);
    const current = mine.filter((r) => r.status === "applied").at(-1) ?? null;
    const base = {
      lineItemId: first.lineItemId,
      productId: String(meta.productId),
      variantId: String(meta.variantId),
      title: meta.title ?? "",
      variantTitle: meta.variantTitle ?? null,
      quantity: live.currentQuantity,
      version: current?.version ?? null,
      configuration: current?.configuration ?? null,
      unitMinor: current?.unitMinor ?? first.unitMinor,
      history: mine.map(summary),
    };
    if (state.cancelledAt) out.push({ ...base, editable: false, reason: "order_cancelled" });
    else if (live.unfulfilledQuantity < live.quantity) out.push({ ...base, editable: false, reason: "line_fulfilled" });
    else if (mine.some((r) => r.status === "pending")) out.push({ ...base, editable: false, reason: "change_pending" });
    else out.push({ ...base, editable: true });
  }
  return out;
}
