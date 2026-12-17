import { storeScope } from "./store-scope.server.js";

// Shopify lookups by id (`nodes(ids: $ids)`: unit costs, collections, files ...) only answer for ids that belong to the store asked. A list that
// shows several stores' lines asks the store the app is open in first, then asks the other linked stores for the ids it could not find.
const BY_IDS = /\bnodes\s*\(\s*ids\s*:/;

/** `graphql` for the store the app is open in; `others` are functions that give the other linked stores' clients (called only when needed). */
export function acrossStores(graphql, others) {
  if (!others.length) return graphql;
  return async (query, options = {}) => {
    const res = await graphql(query, options);
    const ids = options?.variables?.ids;
    if (!BY_IDS.test(String(query)) || !Array.isArray(ids)) return res;
    const body = await res.json();
    const nodes = body?.data?.nodes;
    if (!Array.isArray(nodes)) return Response.json(body);
    for (const other of others) {
      const missing = nodes.map((n, i) => (n ? -1 : i)).filter((i) => i >= 0);
      if (!missing.length) break;
      try {
        const found = (await (await (await other())(query, { ...options, variables: { ...options.variables, ids: missing.map((i) => ids[i]) } })).json())?.data?.nodes;
        if (Array.isArray(found)) missing.forEach((i, k) => { if (found[k]) nodes[i] = found[k]; });
      } catch { /* that store cannot be read: its items stay blank */ }
    }
    return Response.json(body);
  };
}

/** `graphql` that also finds, in the other linked stores, the products and files the store the app is open in does not have (for lists of several stores). */
export async function crossStoreGraphql(database, ownShop, graphql) {
  const { options } = await storeScope(database, ownShop);
  if (!options.length) return graphql;
  const { unauthenticated } = await import("../shopify.server.js");
  return acrossStores(graphql, options.map((o) => async () => (await unauthenticated.admin(o.shop)).admin.graphql));
}
