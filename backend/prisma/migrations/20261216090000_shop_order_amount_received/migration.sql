-- Money confirmed as received on a shop order, so editing the order's items can show a balance
-- to collect or a refund to give. Until now it was derived: the total once paid in full, the
-- deposit while only that was in.
ALTER TABLE "ShopOrder" ADD COLUMN "amountReceived" DECIMAL(10,2) NOT NULL DEFAULT 0;

UPDATE "ShopOrder" SET "amountReceived" = "total" WHERE "status" = 'PAID';
UPDATE "ShopOrder" SET "amountReceived" = "amountDue" WHERE "status" = 'DEPOSIT_PAID';
