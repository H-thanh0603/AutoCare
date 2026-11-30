/*
  Warnings:

  - You are about to drop the column `tax_code` on the `garages` table. All the data in the column will be lost.
  - You are about to drop the column `invoice_form_symbol` on the `invoices` table. All the data in the column will be lost.
  - You are about to drop the column `invoice_serial` on the `invoices` table. All the data in the column will be lost.

*/
-- AlterEnum
ALTER TYPE "PaymentMethod" ADD VALUE 'VNPAY';

-- DropIndex
DROP INDEX "customers_name_trgm_idx";

-- DropIndex
DROP INDEX "customers_phone_trgm_idx";

-- DropIndex
DROP INDEX "inspections_repairOrderId_idx";

-- DropIndex
DROP INDEX "parts_name_trgm_idx";

-- DropIndex
DROP INDEX "parts_sku_trgm_idx";

-- DropIndex
DROP INDEX "repair_orders_code_trgm_idx";

-- DropIndex
DROP INDEX "vehicles_licensePlate_trgm_idx";

-- DropIndex
DROP INDEX "vehicles_vin_trgm_idx";

-- AlterTable
ALTER TABLE "garages" DROP COLUMN "tax_code",
ADD COLUMN     "taxCode" TEXT;

-- AlterTable
ALTER TABLE "invoices" DROP COLUMN "invoice_form_symbol",
DROP COLUMN "invoice_serial",
ADD COLUMN     "invoiceFormSymbol" TEXT NOT NULL DEFAULT '1',
ADD COLUMN     "invoiceSerial" TEXT;
