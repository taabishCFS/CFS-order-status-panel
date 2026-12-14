-- A date chosen on the customer's page is only a requested date (kept in delivery history), not the delivery date.
UPDATE "DeliveryBooking" SET "date" = NULL WHERE "bookedByName" = 'By Customer';
