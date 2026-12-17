-- The status record (statuses, expected dates, delivery, history) of an order that belongs to another linked store is kept here,
-- not in that store's order metafield, so a read-only or sister store's orders can be worked from the hub.
CREATE TABLE "OrderState" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "digest" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "OrderState_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "OrderState_shop_orderId_key" ON "OrderState"("shop", "orderId");
