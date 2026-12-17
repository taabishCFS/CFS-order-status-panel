-- A store the hub shows orders of is "linked". Removing a store only unlinks it: its orders stay saved and it can be linked again.
ALTER TABLE "Store" ADD COLUMN "linked" BOOLEAN NOT NULL DEFAULT true;
