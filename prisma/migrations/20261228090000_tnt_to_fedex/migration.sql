-- The courier changed from TNT to FedEx: carrier marks and delivery history already saved move to the new name.
UPDATE "DeliveryBooking" SET "partner" = 'FedEx' WHERE "partner" = 'TNT';
UPDATE "DeliveryHistory" SET "partner" = 'FedEx' WHERE "partner" = 'TNT';
