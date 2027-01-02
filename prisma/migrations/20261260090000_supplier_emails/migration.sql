-- Supplier emails: switch, flag wait, admin addresses, editable wording, and a log of what was sent.
ALTER TABLE "ShopSetting" ADD COLUMN "supplierEmailsOn" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "ShopSetting" ADD COLUMN "supplierEmailFlagDays" INTEGER NOT NULL DEFAULT 30;
ALTER TABLE "ShopSetting" ADD COLUMN "supplierEmailAdminTo" TEXT;
ALTER TABLE "ShopSetting" ADD COLUMN "supplierEmailTexts" JSONB;

CREATE TABLE "SupplierEmailLog" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "supplierName" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "dueKey" TEXT,
    "recipient" TEXT NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "flaggedAt" TIMESTAMP(3),
    "adminEmailedAt" TIMESTAMP(3),
    CONSTRAINT "SupplierEmailLog_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "SupplierEmailLog_shop_supplierId_kind_idx" ON "SupplierEmailLog"("shop", "supplierId", "kind");
CREATE INDEX "SupplierEmailLog_shop_sentAt_idx" ON "SupplierEmailLog"("shop", "sentAt");
