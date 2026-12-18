-- Which brands get their stock from containers and which from free stock (set on the Brand terms page; shared from the hub).
CREATE TABLE "BrandStock" (
    "shop" TEXT NOT NULL,
    "brand" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "updatedByName" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "BrandStock_pkey" PRIMARY KEY ("shop","brand")
);
