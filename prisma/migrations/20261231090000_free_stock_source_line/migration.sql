ALTER TABLE "FreeStock" ADD COLUMN "sourceLineId" TEXT;
CREATE INDEX "FreeStock_shop_sourceLineId_idx" ON "FreeStock"("shop", "sourceLineId");
