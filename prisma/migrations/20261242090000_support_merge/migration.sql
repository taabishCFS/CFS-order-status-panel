-- Support tickets: a ticket merged into another keeps its row (so later mail on its thread lands on the right ticket).
ALTER TABLE "SupportTicket" ADD COLUMN "mergedIntoId" TEXT;
