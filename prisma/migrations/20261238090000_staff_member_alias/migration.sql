-- One person signed in from two stores has a different Shopify user id in each: keep one row and remember the other ids.
ALTER TABLE "StaffMember" ADD COLUMN "email" TEXT;
ALTER TABLE "StaffMember" ADD COLUMN "aliases" TEXT[] DEFAULT ARRAY[]::TEXT[];
CREATE INDEX "StaffMember_shop_email_idx" ON "StaffMember"("shop", "email");
