ALTER TABLE "RefundRequest" ADD COLUMN "attachmentId" TEXT, ADD COLUMN "attachmentName" TEXT, ADD COLUMN "attachmentUrl" TEXT, ADD COLUMN "emailOutboxId" TEXT;
ALTER TABLE "EmailOutbox" ADD COLUMN "attachments" JSONB;
