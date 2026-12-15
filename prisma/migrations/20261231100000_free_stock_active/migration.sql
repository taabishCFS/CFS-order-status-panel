ALTER TABLE "FreeStock" ADD COLUMN "isActive" BOOLEAN NOT NULL DEFAULT true;
CREATE INDEX "FreeStock_shop_itemType_isActive_idx" ON "FreeStock"("shop","itemType","isActive");
