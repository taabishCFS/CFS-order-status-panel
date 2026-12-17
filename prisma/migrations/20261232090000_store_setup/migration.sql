-- The site (CFS, UD, TFS ...) an order gets when it carries no site tag: set once per store.
ALTER TABLE "ShopSetting" ADD COLUMN "defaultSite" TEXT;

-- Every vendor (brand) the store's Shopify products carry, so a brand shows in the lists before its first order.
CREATE TABLE "ShopVendor" (
    "shop" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShopVendor_pkey" PRIMARY KEY ("shop","name")
);
