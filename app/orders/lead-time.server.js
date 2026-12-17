// A new order: each item gets an expected date from its product's delivery time metafield, as the old checkout did.
import { applyExpectedDate } from "../../extensions/cfs-order-status/src/detailState";
import { archiveEntries } from "../../extensions/cfs-order-status/src/archive";
import { commitChange } from "../../extensions/cfs-order-status/src/save";
import { loadState, saveState } from "../../extensions/cfs-order-status/src/store";
import { fetchOrder } from "./fetch-order.server.js";
import { mapOrder } from "./map-order.js";
import { upsertOrder } from "./mirror.server.js";
import { expectedDateFrom, leadDays } from "./lead-time.js";

const ACTOR = { id: null, name: "New Order", source: "self-declared" };

const QUERY = `#graphql
  query CfsLeadTimes($id: ID!) {
    order(id: $id) {
      createdAt
      lineItems(first: 100) {
        nodes { id product { leadTime: metafield(namespace: "custom", key: "vnotificationtitle") { value } } }
      }
    }
  }`;

/**
 * The delivery time of each line's product, in days (the upper end of "6-8 Weeks"): { [lineId]: days }. Lines whose product has none are left out.
 * The expected-date email uses it to tell a late item from an on-time one, as the old page did.
 */
export async function lineLeadDays(graphql, orderId) {
  const body = await (await graphql(QUERY, { variables: { id: orderId } })).json();
  if (body.errors?.length) throw new Error(body.errors.map((e) => e.message).join("; "));
  const out = {};
  for (const line of body.data?.order?.lineItems.nodes ?? []) {
    const days = leadDays(line.product?.leadTime?.value);
    if (days !== null) out[line.id] = days;
  }
  return out;
}

/**
 * Sets the missing expected dates of one order. Returns how many items got a date. Retries once if the order changed meanwhile.
 * onlyLineIds limits it to those lines (a product just added) and `from` counts the delivery time from that moment instead of the order date.
 */
export async function setLeadTimeDates(db, { shop, graphql, orderId, deps = {}, onlyLineIds = null, from = null }) {
  const body = await (await graphql(QUERY, { variables: { id: orderId } })).json();
  if (body.errors?.length) throw new Error(body.errors.map((e) => e.message).join("; "));
  const order = body.data.order;
  const dates = (order?.lineItems.nodes ?? [])
    .filter((line) => !onlyLineIds || onlyLineIds.includes(line.id))
    .map((line) => ({ id: line.id, date: expectedDateFrom(from ?? order.createdAt, line.product?.leadTime?.value) }))
    .filter((line) => line.date);
  if (dates.length === 0) return 0;

  const fetchFn = async (_url, init) => {
    const { query, variables } = JSON.parse(init.body);
    return graphql(query, { variables });
  };
  const load = deps.load ?? ((id) => loadState(id, fetchFn));
  const commit = deps.commit ?? ((id, current, next, digest) => commitChange(id, current, next, digest, { archive: (i, entries) => archiveEntries(i, entries, fetchFn), save: (i, state, d) => saveState(i, state, d, fetchFn) }));
  const sync = deps.sync ?? (async (id) => upsertOrder(db, mapOrder(shop, await fetchOrder(graphql, id))));
  const now = deps.now ?? (() => new Date().toISOString());

  for (let attempt = 0; attempt < 2; attempt++) {
    const loaded = await load(orderId);
    let next = loaded.state;
    let count = 0;
    // One history entry per date, so items due together are listed together.
    for (const date of new Set(dates.map((line) => line.date))) {
      const lineIds = dates.filter((line) => line.date === date && !next.expected?.[line.id]).map((line) => line.id);
      if (lineIds.length === 0) continue;
      next = applyExpectedDate(next, { lineIds, date, actor: ACTOR, now: now(), entryId: `lead-time-${date}-${Date.now()}` });
      count += lineIds.length;
    }
    if (count === 0) return 0;
    const saved = await commit(orderId, loaded.state, next, loaded.digest);
    if (saved.ok) { await sync(orderId); return count; }
    if (saved.reason !== "stale" || attempt === 1) throw new Error(saved.message);
  }
  return 0;
}
