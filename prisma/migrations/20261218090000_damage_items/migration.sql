-- CreateTable
CREATE TABLE "DamageItem" (
    "id" SERIAL NOT NULL,
    "shop" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "orderName" TEXT NOT NULL,
    "lineId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "sku" TEXT,
    "vendor" TEXT,
    "qty" INTEGER NOT NULL,
    "reason" TEXT,
    "fileId" TEXT NOT NULL,
    "fileUrl" TEXT,
    "addedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DamageItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DamageItem_shop_orderId_idx" ON "DamageItem"("shop", "orderId");

-- CreateIndex
CREATE INDEX "DamageItem_shop_createdAt_idx" ON "DamageItem"("shop", "createdAt");
