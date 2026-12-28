-- The payment method names that mean "paid at the shop counter" (card or cash taken in the store): edited on Settings.
ALTER TABLE "ShopSetting" ADD COLUMN "storePaymentNames" JSONB;
