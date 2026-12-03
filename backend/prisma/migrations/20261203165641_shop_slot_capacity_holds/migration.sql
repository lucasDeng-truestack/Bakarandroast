-- AlterTable
ALTER TABLE "ShopOrder" ADD COLUMN     "holdUntil" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "SystemSettings" ADD COLUMN     "shopSlotCapacity" INTEGER NOT NULL DEFAULT 1;

-- CreateIndex
CREATE INDEX "ShopOrder_fulfilmentDate_timeSlot_idx" ON "ShopOrder"("fulfilmentDate", "timeSlot");
