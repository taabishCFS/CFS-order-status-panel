-- A container allocation that was taken back or cancelled is remembered here, so the order page can show it struck through like the old page.
-- Nothing reads this table to count stock.
CREATE TABLE "ContainerAllocationVoid" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "lineId" TEXT NOT NULL,
    "qty" INTEGER NOT NULL,
    "containerNo" TEXT NOT NULL,
    "itemVendor" TEXT NOT NULL,
    "productCode" TEXT NOT NULL,
    "warehouseCode" TEXT,
    "expectedDate" TEXT,
    "reason" TEXT NOT NULL,
    "cancelledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ContainerAllocationVoid_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ContainerAllocationVoid_shop_orderId_idx" ON "ContainerAllocationVoid"("shop", "orderId");
