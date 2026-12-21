-- Support tickets: priority, whether the owner was picked automatically or by hand, the brands of the linked orders, and the overdue-ticket alert address.
ALTER TABLE "SupportTicket" ADD COLUMN "priority" TEXT NOT NULL DEFAULT 'normal';
ALTER TABLE "SupportTicket" ADD COLUMN "assignedBy" TEXT NOT NULL DEFAULT 'auto';
ALTER TABLE "SupportTicket" ADD COLUMN "brands" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "ShopSetting" ADD COLUMN "ticketAlertTo" TEXT;
