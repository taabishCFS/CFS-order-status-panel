-- CreateTable
CREATE TABLE "OrderReview" (
    "shop" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "eligible" BOOLEAN NOT NULL DEFAULT false,
    "requestSent" BOOLEAN NOT NULL DEFAULT false,
    "sentAt" TIMESTAMP(3),
    "updatedByName" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrderReview_pkey" PRIMARY KEY ("shop","orderId")
);
