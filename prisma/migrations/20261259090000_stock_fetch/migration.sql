-- Stock automation: supplier website fetch by the worker (B34d).
ALTER TABLE "ShopSetting" ADD COLUMN "stockFetchOn" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "SupplierMaster" ADD COLUMN "stockFetchedAt" TIMESTAMP(3), ADD COLUMN "stockFetchTriedAt" TIMESTAMP(3), ADD COLUMN "stockFetchNote" TEXT, ADD COLUMN "stockFetchNow" BOOLEAN NOT NULL DEFAULT false;
