import "@shopify/shopify-app-react-router/adapters/node";
import { ApiVersion, AppDistribution, shopifyApp } from "@shopify/shopify-app-react-router/server";
import { PrismaSessionStorage } from "@shopify/shopify-app-session-storage-prisma";
import { EncryptedSessionStorage } from "./encrypted-session-storage.server";
import prisma from "./db.server";
import { guardContext } from "./settings/read-only.server";
import { onboardStore } from "./settings/store-setup.server";

const shopify = shopifyApp({
  apiKey: process.env.SHOPIFY_API_KEY,
  apiSecretKey: process.env.SHOPIFY_API_SECRET || "",
  apiVersion: ApiVersion.October26,
  scopes: process.env.SCOPES?.split(","),
  appUrl: process.env.SHOPIFY_APP_URL || "",
  authPathPrefix: "/auth",
  sessionStorage: new EncryptedSessionStorage(
    new PrismaSessionStorage(prisma),
    process.env.SESSION_ENCRYPTION_KEY,
  ),
  // The first sign-in of a store sets it up (Stores row, brands, existing orders) in the background, so installing on a new store needs no manual steps.
  hooks: {
    afterAuth: async ({ session, admin }) => {
      if (session.isOnline) return;
      void onboardStore(prisma, { shop: session.shop, graphql: admin.graphql }).catch((e) => console.error(`Onboarding ${session.shop} failed`, e?.message ?? e));
    },
  },
  distribution: AppDistribution.AppStore,
  future: { expiringOfflineAccessTokens: true },
  // Online tokens name the signed-in staff member; offline tokens serve webhooks and background work.
  useOnlineTokens: true,
  ...(process.env.SHOP_CUSTOM_DOMAIN ? { customShopDomains: [process.env.SHOP_CUSTOM_DOMAIN] } : {}),
});

export default shopify;
export const apiVersion = ApiVersion.October26;
export const addDocumentResponseHeaders = shopify.addDocumentResponseHeaders;
// Every Admin API client handed out passes through guardContext, so a read-only (test) store can be read but never changed.
export const authenticate = { ...shopify.authenticate, admin: async (request) => guardContext(await shopify.authenticate.admin(request)) };
export const unauthenticated = { ...shopify.unauthenticated, admin: async (shop) => guardContext(await shopify.unauthenticated.admin(shop)) };
export const login = shopify.login;
export const registerWebhooks = shopify.registerWebhooks;
export const sessionStorage = shopify.sessionStorage;
