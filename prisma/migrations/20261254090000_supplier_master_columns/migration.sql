-- The supplier master now has every column of the master sheet. "scrape" is a Stock Format, not a Stock Source.
ALTER TABLE "SupplierMaster" ADD COLUMN "stockFormat" TEXT,
ADD COLUMN "account" TEXT,
ADD COLUMN "delivery" TEXT,
ADD COLUMN "paymentTerms" TEXT,
ADD COLUMN "creditLimit" TEXT,
ADD COLUMN "supplierEmail" TEXT,
ADD COLUMN "address" TEXT,
ADD COLUMN "contactNo" TEXT,
ADD COLUMN "loginUser" TEXT,
ADD COLUMN "loginPassword" TEXT,
ADD COLUMN "sdPercent" TEXT,
ADD COLUMN "markup" TEXT;

UPDATE "SupplierMaster" SET "stockFormat" = 'Scrape', "stockSource" = 'online' WHERE "stockSource" = 'scrape';
