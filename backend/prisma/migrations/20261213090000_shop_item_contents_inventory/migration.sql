-- AlterTable: order items keep a copy of what the package contains.
ALTER TABLE "ShopOrderItem" ADD COLUMN     "includes" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "description" TEXT NOT NULL DEFAULT '';

-- Existing orders: copy the contents from the package as it is today (one that was deleted stays empty).
UPDATE "ShopOrderItem" AS i
SET "includes" = p."includes", "description" = p."description"
FROM "ShopPackage" AS p
WHERE p."id" = i."packageKey";

-- CreateTable
CREATE TABLE "ShopInventoryItem" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "unit" TEXT NOT NULL DEFAULT '',
    "quantity" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "lowStockAt" DECIMAL(10,2),
    "note" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShopInventoryItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShopInventoryMovement" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "delta" DECIMAL(10,2) NOT NULL,
    "balance" DECIMAL(10,2) NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "byName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShopInventoryMovement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ShopInventoryItem_name_idx" ON "ShopInventoryItem"("name");

-- CreateIndex
CREATE INDEX "ShopInventoryMovement_itemId_createdAt_idx" ON "ShopInventoryMovement"("itemId", "createdAt");

-- AddForeignKey
ALTER TABLE "ShopInventoryMovement" ADD CONSTRAINT "ShopInventoryMovement_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "ShopInventoryItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;
