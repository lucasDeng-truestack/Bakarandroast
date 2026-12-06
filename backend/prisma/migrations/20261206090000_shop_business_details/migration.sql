-- AlterTable
ALTER TABLE "SystemSettings" ADD COLUMN     "shopBusinessAddress" TEXT,
ADD COLUMN     "shopBusinessName" TEXT,
ADD COLUMN     "shopBusinessRegNo" TEXT;

-- The registered business, from the owner's SSM record (editable in admin Settings afterwards).
UPDATE "SystemSettings"
SET "shopBusinessName" = 'BAKAR & ROAST RESOURCES',
    "shopBusinessRegNo" = '202403299702 (003667782-W)'
WHERE "shopBusinessName" IS NULL AND "shopBusinessRegNo" IS NULL;
