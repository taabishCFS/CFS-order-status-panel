-- Support tickets panel: mailboxes, departments, tickets, messages, linked orders and events.
CREATE TABLE "SupportMailbox" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "queue" TEXT NOT NULL DEFAULT 'support',
    "defaultDepartment" TEXT,
    "connection" TEXT NOT NULL DEFAULT 'none',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "lastPolledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SupportMailbox_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "SupportMailbox_shop_address_key" ON "SupportMailbox"("shop", "address");

CREATE TABLE "SupportDepartment" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "queue" TEXT NOT NULL DEFAULT 'support',
    "keywords" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "staffIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "active" BOOLEAN NOT NULL DEFAULT true,
    CONSTRAINT "SupportDepartment_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "SupportDepartment_shop_name_key" ON "SupportDepartment"("shop", "name");

CREATE TABLE "SupportTicket" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "shop" TEXT NOT NULL,
    "mailboxId" TEXT NOT NULL,
    "threadKey" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "customerEmail" TEXT NOT NULL,
    "customerName" TEXT NOT NULL DEFAULT '',
    "queue" TEXT NOT NULL DEFAULT 'support',
    "department" TEXT,
    "ownerId" TEXT,
    "ownerName" TEXT,
    "status" TEXT NOT NULL DEFAULT 'new',
    "firstMessageAt" TIMESTAMP(3) NOT NULL,
    "lastMessageAt" TIMESTAMP(3) NOT NULL,
    "lastCustomerAt" TIMESTAMP(3),
    "lastStaffAt" TIMESTAMP(3),
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "SupportTicket_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "SupportTicket_number_key" ON "SupportTicket"("number");
CREATE UNIQUE INDEX "SupportTicket_shop_mailboxId_threadKey_key" ON "SupportTicket"("shop", "mailboxId", "threadKey");
CREATE INDEX "SupportTicket_shop_status_idx" ON "SupportTicket"("shop", "status");
CREATE INDEX "SupportTicket_shop_customerEmail_idx" ON "SupportTicket"("shop", "customerEmail");

CREATE TABLE "SupportMessage" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "ticketId" TEXT NOT NULL,
    "externalId" TEXT,
    "direction" TEXT NOT NULL,
    "fromAddr" TEXT NOT NULL DEFAULT '',
    "toAddr" TEXT NOT NULL DEFAULT '',
    "authorName" TEXT,
    "bodyText" TEXT NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SupportMessage_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "SupportMessage_ticketId_externalId_key" ON "SupportMessage"("ticketId", "externalId");
CREATE INDEX "SupportMessage_shop_ticketId_idx" ON "SupportMessage"("shop", "ticketId");

CREATE TABLE "SupportTicketOrder" (
    "shop" TEXT NOT NULL,
    "ticketId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "orderShop" TEXT NOT NULL DEFAULT '',
    "orderName" TEXT NOT NULL,
    "matchedBy" TEXT NOT NULL,
    CONSTRAINT "SupportTicketOrder_pkey" PRIMARY KEY ("ticketId", "orderId")
);
CREATE INDEX "SupportTicketOrder_shop_orderId_idx" ON "SupportTicketOrder"("shop", "orderId");

CREATE TABLE "SupportEvent" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "ticketId" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actorName" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "detail" TEXT NOT NULL DEFAULT '',
    CONSTRAINT "SupportEvent_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "SupportEvent_shop_ticketId_idx" ON "SupportEvent"("shop", "ticketId");
