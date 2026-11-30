-- CreateTable
CREATE TABLE "CreditNote" (
    "id" SERIAL NOT NULL,
    "shop" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "lineId" TEXT NOT NULL,
    "orderName" TEXT NOT NULL,
    "amountMinor" INTEGER NOT NULL,
    "stampAt" TIMESTAMP(3),
    "received" BOOLEAN NOT NULL DEFAULT false,
    "receivedAt" TIMESTAMP(3),
    "receivedBy" TEXT,
    "used" BOOLEAN NOT NULL DEFAULT false,
    "usedAt" TIMESTAMP(3),
    "usedBy" TEXT,
    "updatedByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CreditNote_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CreditNote_shop_lineId_key" ON "CreditNote"("shop", "lineId");

-- CreateIndex
CREATE INDEX "CreditNote_shop_orderId_idx" ON "CreditNote"("shop", "orderId");
