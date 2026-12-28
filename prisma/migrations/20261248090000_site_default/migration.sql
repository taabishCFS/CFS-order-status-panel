-- Staff choose which site is the default one (used when an order has no site). Every shop starts with its CFS site as the default.
ALTER TABLE "EmailSite" ADD COLUMN "isDefault" BOOLEAN NOT NULL DEFAULT false;
UPDATE "EmailSite" SET "isDefault" = true WHERE "code" = 'CFS';
