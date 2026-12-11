ALTER TABLE "Payment"
  ADD COLUMN "gateway" TEXT NOT NULL DEFAULT 'sandbox',
  ADD COLUMN "checkoutUrl" TEXT,
  ADD COLUMN "checkoutState" TEXT NOT NULL DEFAULT 'NONE',
  ADD COLUMN "gatewayPaymentId" TEXT,
  ADD COLUMN "gatewayCheckedAt" TIMESTAMP(3);
UPDATE "Payment" SET "gateway" = 'cash' WHERE "method" = 'CASH';
CREATE UNIQUE INDEX "Payment_gatewayPaymentId_key" ON "Payment"("gatewayPaymentId");
ALTER TABLE "Refund" ALTER COLUMN "actorId" DROP NOT NULL;
ALTER TABLE "Refund" ADD COLUMN "origin" TEXT NOT NULL DEFAULT 'staff';
