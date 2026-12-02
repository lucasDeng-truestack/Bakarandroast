-- Christmas 2026 items from partner kitchens, sold one by one (add-ons, not packages).
INSERT INTO "ShopPackage" ("id", "name", "tagline", "description", "includes", "images", "price", "active", "sortOrder", "kind", "caterer", "createdAt", "updatedAt")
SELECT v.id, v.name, v.tagline, '', ARRAY[]::TEXT[], ARRAY[]::TEXT[], v.price, true,
       COALESCE((SELECT MAX("sortOrder") FROM "ShopPackage"), 0) + v.n, 'ADDON', v.caterer,
       CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM (VALUES
  ('xmas26-citrus-salad',   1, 'Citrus Vinaigrette Salad',             'Serves 4–5', 59.00, 'Pasta & Salads by Brunch Club'),
  ('xmas26-pumpkin-salad',  2, 'Honey Maple Pumpkin Salad',            'Serves 4–5', 59.00, 'Pasta & Salads by Brunch Club'),
  ('xmas26-tomato-salad',   3, 'Balsamic Tomato Confit Garden Salad',  'Serves 4–5', 59.00, 'Pasta & Salads by Brunch Club'),
  ('xmas26-aglio-olio',     4, 'Mushroom Aglio Olio',                  'Serves 4–5', 69.00, 'Pasta & Salads by Brunch Club'),
  ('xmas26-pesto-pasta',    5, 'Basil Pesto Pasta',                    'Serves 4–5', 79.00, 'Pasta & Salads by Brunch Club'),
  ('xmas26-arrabbiata',     6, 'Spicy Arrabbiata Pasta',               'Serves 4–5', 69.00, 'Pasta & Salads by Brunch Club'),
  ('xmas26-butter-cake',    7, 'Quinnery Classic Butter Cake',         '8 × 8 inches', 79.00, 'Cakes by Quinnery'),
  ('xmas26-cinnamon-cake',  8, 'Cinnamon Swirl Butter Cake',           '8 × 8 inches', 79.00, 'Cakes by Quinnery')
) AS v(id, n, name, tagline, price, caterer)
ON CONFLICT ("id") DO NOTHING;
