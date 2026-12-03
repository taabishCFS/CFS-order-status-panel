// Read-only stores: shops listed in READ_ONLY_SHOPS (comma separated, for example "urbandeco-test.myshopify.com") are test copies of another
// brand's store. The app may read them and keep its own records, but must never change anything in Shopify.
export const READ_ONLY_MESSAGE = "This is a read-only test store: changes are not sent to Shopify, so nothing was saved.";

export const readOnlyShops = (env = process.env) => String(env.READ_ONLY_SHOPS ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
export const isReadOnlyShop = (shop, env = process.env) => Boolean(shop) && readOnlyShops(env).includes(String(shop).trim().toLowerCase());

/** True when a GraphQL document is a mutation (leading # comment lines such as "#graphql" are ignored). */
export const isMutation = (query) => /^\s*mutation\b/.test(String(query ?? "").split("\n").filter((l) => !/^\s*#/.test(l)).join("\n"));

/** Wraps an Admin API client so that, for a read-only shop, any mutation throws instead of reaching Shopify. */
export function guardAdmin(admin, shop, env = process.env) {
  if (!admin || !isReadOnlyShop(shop, env)) return admin;
  return {
    ...admin,
    graphql: (query, options) => {
      if (isMutation(query)) throw new Error(READ_ONLY_MESSAGE);
      return admin.graphql(query, options);
    },
  };
}

/** Applies guardAdmin to what authenticate.admin / unauthenticated.admin return ({ admin, session, ... }). */
export const guardContext = (context, env = process.env) => (context?.admin ? { ...context, admin: guardAdmin(context.admin, context.session?.shop, env) } : context);
