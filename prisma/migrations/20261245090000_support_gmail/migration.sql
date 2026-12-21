CREATE TABLE "SupportMailboxAuth" (
    "mailboxId" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "refreshTokenEnc" TEXT NOT NULL,
    "connectedByName" TEXT,
    "connectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastError" TEXT,

    CONSTRAINT "SupportMailboxAuth_pkey" PRIMARY KEY ("mailboxId")
);
