-- One row per store the app works with: its name, the site its orders belong to, and which one is the hub (the store the team works from).
CREATE TABLE "Store" (
    "shop" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "siteCode" TEXT,
    "isHub" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Store_pkey" PRIMARY KEY ("shop")
);

-- The default site saved on Settings moves into the store's own row.
INSERT INTO "Store" ("shop", "name", "siteCode", "updatedAt")
SELECT "shop", replace("shop", '.myshopify.com', ''), "defaultSite", CURRENT_TIMESTAMP FROM "ShopSetting" WHERE "defaultSite" IS NOT NULL;

ALTER TABLE "ShopSetting" DROP COLUMN "defaultSite";
