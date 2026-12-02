-- Our own kitchen's name on the Bakar & Roast menu, editable in the admin.
ALTER TABLE "SystemSettings" ADD COLUMN "shopHouseKitchen" TEXT NOT NULL DEFAULT 'Bakar & Roast';
