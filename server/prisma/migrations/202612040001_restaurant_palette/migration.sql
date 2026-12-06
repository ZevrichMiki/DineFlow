-- Adopt the refreshed brand accent for the starter configuration.
-- A restaurant's custom accent and all other operational settings are preserved.
ALTER TABLE "RestaurantSettings" ALTER COLUMN "primaryColor" SET DEFAULT '#a7422d';
UPDATE "RestaurantSettings"
SET "primaryColor" = '#a7422d', "updatedAt" = CURRENT_TIMESTAMP
WHERE "id" = 'main' AND LOWER("primaryColor") = '#ff6b35';
