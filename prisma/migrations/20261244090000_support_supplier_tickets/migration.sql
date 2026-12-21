ALTER TABLE "SupportTicket" ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'customer';
ALTER TABLE "SupportTicket" ADD COLUMN "parentId" TEXT;
