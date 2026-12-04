-- CreateTable
CREATE TABLE "ProformaFile" (
    "id" SERIAL NOT NULL,
    "shop" TEXT NOT NULL,
    "fileId" TEXT NOT NULL,
    "fileUrl" TEXT,
    "filename" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "uploadedById" TEXT,
    "uploadedByName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProformaFile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProformaLink" (
    "id" SERIAL NOT NULL,
    "proformaId" INTEGER NOT NULL,
    "shop" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "lineId" TEXT,

    CONSTRAINT "ProformaLink_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProformaLink_shop_orderId_idx" ON "ProformaLink"("shop", "orderId");

-- CreateIndex
CREATE INDEX "ProformaLink_proformaId_idx" ON "ProformaLink"("proformaId");

-- AddForeignKey
ALTER TABLE "ProformaLink" ADD CONSTRAINT "ProformaLink_proformaId_fkey" FOREIGN KEY ("proformaId") REFERENCES "ProformaFile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
