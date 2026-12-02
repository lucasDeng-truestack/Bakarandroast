-- Caterers and add-ons on the /order menu, the pickup address, and the six Christmas add-ons.

-- CreateEnum
CREATE TYPE "ShopItemKind" AS ENUM ('PACKAGE', 'ADDON');

-- AlterTable
ALTER TABLE "ShopPackage" ADD COLUMN "kind" "ShopItemKind" NOT NULL DEFAULT 'PACKAGE',
ADD COLUMN "caterer" TEXT NOT NULL DEFAULT 'Bakar & Roast';

-- AlterTable
ALTER TABLE "ShopOrderItem" ADD COLUMN "caterer" TEXT;

-- AlterTable
ALTER TABLE "SystemSettings" ADD COLUMN "shopPickupAddress" TEXT;

-- Christmas 2026 add-ons, after the existing menu. Fixed ids, so re-running never duplicates
-- them; the owner can edit, hide or delete them in the admin like any other item.
INSERT INTO "ShopPackage" ("id", "name", "tagline", "description", "includes", "images", "price", "active", "sortOrder", "kind", "caterer", "createdAt", "updatedAt")
SELECT v.id, v.name, v.tagline, '', ARRAY[]::TEXT[], ARRAY[]::TEXT[], v.price, true,
       COALESCE((SELECT MAX("sortOrder") FROM "ShopPackage"), 0) + v.n, 'ADDON', 'Bakar & Roast',
       CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM (VALUES
  ('xmas26-wings',       1, 'Smoked BBQ Chicken Wings',               '16 pcs',                                   65.00),
  ('xmas26-lamb',        2, 'Charcoal-Smoked Lamb Shoulder Slices',   '1 kg tray',                                115.00),
  ('xmas26-corn',        3, 'Smoky Garlic Butter Corn on the Cob',    '4 pcs',                                    28.00),
  ('xmas26-stuffing',    4, 'Chestnut Stuffing',                      '500 g',                                    35.00),
  ('xmas26-moutabal',    5, 'Moutabal',                               'Smoky, creamy roasted eggplant dip, 350 g', 32.00),
  ('xmas26-muhammara',   6, 'Muhammara',                              'Roasted red pepper and peanut dip, 350 g', 35.00)
) AS v(id, n, name, tagline, price)
ON CONFLICT ("id") DO NOTHING;
