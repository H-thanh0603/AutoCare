-- AlterTable: Add E-invoice fields to Invoice and Garage
ALTER TABLE "invoices" ADD COLUMN "invoice_form_symbol" TEXT NOT NULL DEFAULT '1',
ADD COLUMN "invoice_serial" TEXT;

ALTER TABLE "garages" ADD COLUMN "tax_code" TEXT;
