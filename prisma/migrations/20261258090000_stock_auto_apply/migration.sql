-- Stock mail: apply lists from confirmed suppliers automatically (B34c3).
ALTER TABLE "ShopSetting" ADD COLUMN "stockMailAuto" BOOLEAN NOT NULL DEFAULT false, ADD COLUMN "stockMailAutoSince" TIMESTAMP(3), ADD COLUMN "stockAutoMax" INTEGER;
