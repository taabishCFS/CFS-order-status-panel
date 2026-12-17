// The status record of an order that belongs to another linked store lives in our own table (OrderState), because that store may be
// read-only and must not be changed. `withOrderState` wraps an Admin API `graphql` function so every piece of code that reads or saves
// the record through Shopify's order metafield (loadState, saveState, the server writers, the order mirror) works unchanged:
//   - the load query and the save mutation are answered from the table;
//   - any other order query that selects the record gets the saved copy put in place of the metafield.
import { createHash } from "node:crypto";

export const digestOf = (value) => createHash("sha1").update(String(value)).digest("hex");
const ORDER_GID = /^gid:\/\/shopify\/Order\/\d+$/;
const answer = (data) => new Response(JSON.stringify({ data }), { status: 200, headers: { "content-type": "application/json" } });

export function withOrderState(db, shop, graphql) {
  return async (query, options = {}) => {
    const text = String(query);
    const variables = options?.variables ?? {};
    if (/query\s+CfsStatus\s*\(/.test(text)) {
      const row = await db.orderState.findUnique({ where: { shop_orderId: { shop, orderId: variables.id } } });
      if (row) return answer({ order: { metafield: { value: row.value, compareDigest: row.digest } } });
      return graphql(query, options); // nothing saved here yet: start from what the store itself holds
    }
    if (/mutation\s+CfsStatusSave\s*\(/.test(text)) {
      const input = variables.metafields?.[0];
      if (!input?.ownerId || typeof input.value !== "string") return answer({ metafieldsSet: { metafields: [], userErrors: [{ code: "INVALID_VALUE", message: "Nothing to save." }] } });
      const where = { shop_orderId: { shop, orderId: input.ownerId } };
      const row = await db.orderState.findUnique({ where });
      if (row && row.digest !== input.compareDigest) return answer({ metafieldsSet: { metafields: [], userErrors: [{ code: "STALE_OBJECT", message: "The record changed since it was loaded." }] } });
      const digest = digestOf(input.value);
      await db.orderState.upsert({ where, create: { shop, orderId: input.ownerId, value: input.value, digest }, update: { value: input.value, digest } });
      return answer({ metafieldsSet: { metafields: [{ compareDigest: digest }], userErrors: [] } });
    }
    const res = await graphql(query, options);
    if (!text.includes("cfs_status")) return res;
    const body = await res.json();
    const nodes = [];
    const walk = (v) => {
      if (Array.isArray(v)) return v.forEach(walk);
      if (!v || typeof v !== "object") return;
      if (typeof v.id === "string" && ORDER_GID.test(v.id) && "metafield" in v) nodes.push(v);
      Object.values(v).forEach(walk);
    };
    walk(body?.data);
    if (nodes.length) {
      const rows = await db.orderState.findMany({ where: { shop, orderId: { in: nodes.map((n) => n.id) } } });
      for (const r of rows) for (const n of nodes) if (n.id === r.orderId) n.metafield = { value: r.value, compareDigest: r.digest };
    }
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  };
}

/** True when this store's order records live in our table: a hub is set, this store is a linked store other than the hub. */
export async function stateInDb(db, shop) {
  const hub = await db.store?.findFirst({ where: { isHub: true }, select: { shop: true } });
  if (!hub || hub.shop === shop) return false;
  return Boolean(await db.store.findFirst({ where: { shop, linked: true }, select: { shop: true } }));
}
