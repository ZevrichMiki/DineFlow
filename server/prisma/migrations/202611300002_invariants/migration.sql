-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "currency" TEXT NOT NULL DEFAULT 'PHP';

-- AlterTable
ALTER TABLE "OrderItem" ADD COLUMN     "categoryName" TEXT NOT NULL DEFAULT '';

UPDATE "OrderItem" i SET "categoryName" = c.name FROM "Product" p JOIN "Category" c ON c.id = p."categoryId" WHERE p.id = i."productId";
ALTER TABLE "Ingredient" ADD CONSTRAINT ingredient_nonnegative CHECK (stock >= 0 AND reserved >= 0 AND reserved <= stock AND cost >= 0 AND minimum >= 0);
ALTER TABLE "Product" ADD CONSTRAINT product_price_nonnegative CHECK (price >= 0 AND "prepMinutes" > 0);
ALTER TABLE "ModifierOption" ADD CONSTRAINT modifier_price_nonnegative CHECK (price >= 0);
ALTER TABLE "ModifierGroup" ADD CONSTRAINT modifier_selection_bounds CHECK ("minSelections" >= 0 AND "maxSelections" >= "minSelections" AND "maxSelections" > 0);
ALTER TABLE "ProductRecipe" ADD CONSTRAINT recipe_positive CHECK (quantity > 0);
ALTER TABLE "ModifierRecipe" ADD CONSTRAINT modifier_recipe_positive CHECK (quantity > 0);
ALTER TABLE "Order" ADD CONSTRAINT order_money_consistent CHECK (subtotal >= 0 AND discount >= 0 AND discount <= subtotal AND tax >= 0 AND total = subtotal - discount + tax AND refunded >= 0 AND refunded <= total);
ALTER TABLE "Order" ADD CONSTRAINT order_valid_status CHECK (status IN ('PENDING_PAYMENT','QUEUED','PREPARING','READY','COMPLETED','CANCELLED'));
ALTER TABLE "Order" ADD CONSTRAINT order_valid_payment CHECK ("paymentStatus" IN ('PENDING','PAID','FAILED','EXPIRED','PARTIALLY_REFUNDED','REFUNDED'));
ALTER TABLE "OrderItem" ADD CONSTRAINT order_item_money CHECK (quantity > 0 AND "unitPrice" >= 0 AND "lineTotal" = "unitPrice" * quantity);
ALTER TABLE "InventoryReservation" ADD CONSTRAINT reservation_positive CHECK (quantity > 0 AND status IN ('RESERVED','RELEASED','CONSUMED'));
ALTER TABLE "Refund" ADD CONSTRAINT refund_positive CHECK (amount > 0);
ALTER TABLE "Payment" ADD CONSTRAINT payment_nonnegative CHECK (amount >= 0 AND (received IS NULL OR received >= 0) AND (change IS NULL OR change >= 0));
CREATE UNIQUE INDEX "one_open_shift_per_cashier" ON "CashierShift" ("userId") WHERE "closedAt" IS NULL;
