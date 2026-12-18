-- Support tickets: rules for senders and subjects that never become tickets.
CREATE TABLE "SupportRule" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "pattern" TEXT NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SupportRule_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "SupportRule_shop_kind_pattern_key" ON "SupportRule"("shop", "kind", "pattern");
