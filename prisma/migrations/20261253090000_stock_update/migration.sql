-- AlterTable
ALTER TABLE "ShopSetting" ADD COLUMN "stockUpdatesOn" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "stockTargetShops" JSONB;

-- CreateTable
CREATE TABLE "StockRun" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "targetShop" TEXT NOT NULL,
    "brand" TEXT NOT NULL,
    "vendors" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'upload',
    "byName" TEXT,
    "status" TEXT NOT NULL DEFAULT 'running',
    "counts" JSONB,
    "result" JSONB,
    "error" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "StockRun_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StockRun_shop_startedAt_idx" ON "StockRun"("shop", "startedAt");
