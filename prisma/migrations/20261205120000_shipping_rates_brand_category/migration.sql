-- Shipping per brand / category plus "always free shipping" switches.
-- Rate precedence at checkout: product shipping_per_unit (> 0) → brand rate → category rate → default ₹99.
-- free_shipping on the product, its brand or its category makes the line ship free regardless of threshold.
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "free_shipping" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "brands" ADD COLUMN IF NOT EXISTS "shipping_per_unit" DECIMAL(10,2);
ALTER TABLE "brands" ADD COLUMN IF NOT EXISTS "free_shipping" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "categories" ADD COLUMN IF NOT EXISTS "shipping_per_unit" DECIMAL(10,2);
ALTER TABLE "categories" ADD COLUMN IF NOT EXISTS "free_shipping" BOOLEAN NOT NULL DEFAULT false;
