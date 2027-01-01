-- The supplier master list: one row per supplier brand with its stock source, how often stock comes, and when its price and data were last updated.
CREATE TABLE "SupplierMaster" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "legacyBrandId" INTEGER,
    "name" TEXT NOT NULL,
    "vendor" TEXT,
    "deliveryTime" TEXT,
    "website" TEXT,
    "stockSource" TEXT NOT NULL DEFAULT 'none',
    "stockFrequency" TEXT NOT NULL DEFAULT 'none',
    "priceDate" TEXT,
    "priceNote" TEXT,
    "dataDate" TEXT,
    "dataNote" TEXT,
    "comments" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "updatedByName" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SupplierMaster_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "SupplierMaster_shop_legacyBrandId_key" ON "SupplierMaster"("shop", "legacyBrandId");
CREATE INDEX "SupplierMaster_shop_name_idx" ON "SupplierMaster"("shop", "name");

-- Every change to a price or data date, with who made it.
CREATE TABLE "SupplierDateLog" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "masterId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "oldDate" TEXT,
    "newDate" TEXT,
    "oldNote" TEXT,
    "newNote" TEXT,
    "byName" TEXT,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SupplierDateLog_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "SupplierDateLog_shop_masterId_at_idx" ON "SupplierDateLog"("shop", "masterId", "at");

-- How many months after a price or data date the supplier is asked for a new one (three times a year = 4).
ALTER TABLE "ShopSetting" ADD COLUMN "supplierReminderMonths" INTEGER NOT NULL DEFAULT 4;
