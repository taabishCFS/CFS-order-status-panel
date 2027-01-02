-- The FTP host a few supplier connectors log in to (Indian Hub), and the weeks counted as in stock for lead-time lists (Exclusive Sofas).
ALTER TABLE "SupplierMaster" ADD COLUMN "loginHost" TEXT;
ALTER TABLE "SupplierMaster" ADD COLUMN "inStockWeeks" TEXT;
