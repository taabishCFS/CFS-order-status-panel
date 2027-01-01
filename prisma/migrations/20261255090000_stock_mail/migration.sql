-- Stock lists by email (B34c): the switch, each supplier's senders / subject words / column mapping, the IMAP mailbox and the stored attachments.
ALTER TABLE "ShopSetting" ADD COLUMN "stockMailOn" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "SupplierMaster" ADD COLUMN "stockSenders" TEXT,
ADD COLUMN "stockSubject" TEXT,
ADD COLUMN "stockMapping" JSONB,
ADD COLUMN "stockSpecial" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "StockMailbox" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "host" TEXT NOT NULL DEFAULT 'imap.gmail.com',
    "port" INTEGER NOT NULL DEFAULT 993,
    "passwordEnc" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "lastPolledAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StockMailbox_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "StockMailbox_shop_address_key" ON "StockMailbox"("shop", "address");

CREATE TABLE "StockMailFile" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "supplierId" TEXT,
    "mailbox" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "fromAddr" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL,
    "filename" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "content" BYTEA NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'new',
    "note" TEXT,
    "usedAt" TIMESTAMP(3),
    "usedByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StockMailFile_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "StockMailFile_shop_messageId_filename_key" ON "StockMailFile"("shop", "messageId", "filename");
CREATE INDEX "StockMailFile_shop_status_receivedAt_idx" ON "StockMailFile"("shop", "status", "receivedAt");
