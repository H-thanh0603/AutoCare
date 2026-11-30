-- VNPay transaction lookup table: globally unique txnRef -> garage+invoice mapping,
-- so gateway callbacks cannot be misrouted across tenants.
CREATE TYPE "VnpayTransactionStatus" AS ENUM ('PENDING', 'COMPLETED', 'FAILED');

CREATE TABLE "vnpay_transactions" (
    "id" TEXT NOT NULL,
    "garageId" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "txnRef" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "status" "VnpayTransactionStatus" NOT NULL DEFAULT 'PENDING',
    "responseCode" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "vnpay_transactions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "vnpay_transactions_txnRef_key" ON "vnpay_transactions"("txnRef");
CREATE INDEX "vnpay_transactions_invoiceId_idx" ON "vnpay_transactions"("invoiceId");

ALTER TABLE "vnpay_transactions"
  ADD CONSTRAINT "vnpay_transactions_invoiceId_fkey"
  FOREIGN KEY ("invoiceId") REFERENCES "invoices"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

-- Idempotency at the database level: a VNPay reference may be recorded at most once,
-- even if both the return URL and the IPN webhook (or replays) race each other.
CREATE UNIQUE INDEX "payments_vnpay_reference_key"
  ON "payments" ("reference")
  WHERE "method" = 'VNPAY' AND "reference" IS NOT NULL;

-- Reinstate trigram search indexes. NOTE: prisma migrate cannot represent
-- gin_trgm_ops in schema.prisma, so future `migrate dev` diffs will try to drop
-- these again — they must be re-added manually after any schema diff migration.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS "customers_name_trgm_idx" ON "customers" USING gin ("name" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "customers_phone_trgm_idx" ON "customers" USING gin ("phone" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "vehicles_licensePlate_trgm_idx" ON "vehicles" USING gin ("licensePlate" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "vehicles_vin_trgm_idx" ON "vehicles" USING gin ("vin" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "repair_orders_code_trgm_idx" ON "repair_orders" USING gin ("code" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "parts_name_trgm_idx" ON "parts" USING gin ("name" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "parts_sku_trgm_idx" ON "parts" USING gin ("sku" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "inspections_repairOrderId_idx" ON "inspections"("repairOrderId");

-- FK lookup indexes Postgres does not create automatically (portal + join paths).
CREATE INDEX IF NOT EXISTS "repair_orders_customerId_idx" ON "repair_orders"("customerId");
CREATE INDEX IF NOT EXISTS "invoices_customerId_idx" ON "invoices"("customerId");
CREATE INDEX IF NOT EXISTS "appointments_customerId_idx" ON "appointments"("customerId");
CREATE INDEX IF NOT EXISTS "inventory_transactions_workTaskId_idx" ON "inventory_transactions"("workTaskId");
CREATE INDEX IF NOT EXISTS "maintenance_records_repairOrderId_idx" ON "maintenance_records"("repairOrderId");

-- Notification lists are sorted by createdAt per user.
CREATE INDEX IF NOT EXISTS "notifications_userId_createdAt_idx" ON "notifications"("userId", "createdAt" DESC);
