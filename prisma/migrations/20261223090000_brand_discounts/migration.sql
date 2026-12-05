-- CreateTable
CREATE TABLE "BrandDiscount" (
    "shop" TEXT NOT NULL,
    "brand" TEXT NOT NULL,
    "regularHundredths" INTEGER NOT NULL DEFAULT 0,
    "prepaymentHundredths" INTEGER NOT NULL DEFAULT 0,
    "collectionHundredths" INTEGER NOT NULL DEFAULT 0,
    "updatedByName" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BrandDiscount_pkey" PRIMARY KEY ("shop","brand")
);
