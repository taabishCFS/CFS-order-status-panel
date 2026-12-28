-- The company's legal details printed on invoices, delivery notes and supplier order forms: edited on Settings.
ALTER TABLE "ShopSetting" ADD COLUMN "companyDetails" JSONB;
