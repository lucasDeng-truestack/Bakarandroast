-- AlterTable
ALTER TABLE "ShopOrder" ADD COLUMN     "parentId" TEXT;

-- CreateIndex
CREATE INDEX "ShopOrder_parentId_idx" ON "ShopOrder"("parentId");

-- AddForeignKey
ALTER TABLE "ShopOrder" ADD CONSTRAINT "ShopOrder_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "ShopOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;
