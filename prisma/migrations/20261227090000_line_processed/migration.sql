-- CreateTable
CREATE TABLE "LineProcessed" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "lineId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "processedAt" TIMESTAMP(3) NOT NULL,
    "processedByName" TEXT,

    CONSTRAINT "LineProcessed_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "LineProcessed_shop_lineId_key" ON "LineProcessed"("shop", "lineId");

-- CreateIndex
CREATE INDEX "LineProcessed_shop_orderId_idx" ON "LineProcessed"("shop", "orderId");
