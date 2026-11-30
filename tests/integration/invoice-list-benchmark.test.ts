/**
 * Benchmark evidence for the invoice-list optimization.
 * Seeds 2,000 invoices x 2 payments into a scratch garage and times:
 *  - OLD: load everything into Node, sum in JS (previous implementation)
 *  - NEW: SQL totals + one page of 20 rows
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { performance } from "perf_hooks";

import { getInvoiceListPage, getInvoiceTotals } from "@/features/invoices/service";
import { prisma } from "@/lib/prisma";

const PREFIX = `bench-${Date.now()}`;
const INVOICE_COUNT = 2000;

let garageId: string;
let customerId: string;

beforeAll(async () => {
  const garage = await prisma.garage.create({ data: { name: `${PREFIX}-garage`, phone: "0900000000" } });
  garageId = garage.id;
  const customer = await prisma.customer.create({ data: { garageId, name: "Bench", phone: PREFIX } });
  customerId = customer.id;

  // Bulk-insert invoices + payments in batches with createMany.
  const batchSize = 250;
  for (let b = 0; b < INVOICE_COUNT / batchSize; b++) {
    const invoices = [];
    for (let i = 0; i < batchSize; i++) {
      const n = b * batchSize + i;
      invoices.push({
        garageId,
        code: `INV-BENCH-${n}`,
        customerId,
        status: n % 3 === 0 ? "PARTIALLY_PAID" as const : "PAID" as const,
        subtotal: 1000000,
        totalAmount: 1000000,
        paidAmount: n % 3 === 0 ? 400000 : 1000000,
        issuedAt: new Date(),
      });
    }
    await prisma.invoice.createMany({ data: invoices });
  }
  const allInvoices = await prisma.invoice.findMany({ where: { garageId }, select: { id: true } });
  const payments = allInvoices.flatMap((inv) => [
    { garageId, invoiceId: inv.id, type: "PAYMENT" as const, method: "CASH" as const, amount: 300000 },
    { garageId, invoiceId: inv.id, type: "PAYMENT" as const, method: "BANK_TRANSFER" as const, amount: 100000 },
  ]);
  for (let b = 0; b < payments.length / 1000; b++) {
    await prisma.payment.createMany({ data: payments.slice(b * 1000, (b + 1) * 1000) });
  }
}, 120_000);

afterAll(async () => {
  await prisma.payment.deleteMany({ where: { garageId } });
  await prisma.invoice.deleteMany({ where: { garageId } });
  await prisma.customer.deleteMany({ where: { garageId } });
  await prisma.garage.deleteMany({ where: { id: garageId } });
});

describe("invoice list benchmark (2,000 invoices, 4,000 payments)", () => {
  it("measures OLD full-load vs NEW sql+pagination and validates correctness", async () => {
    // ---- OLD pattern ----
    const t0 = performance.now();
    const all = await prisma.invoice.findMany({
      where: { garageId },
      include: {
        customer: { select: { id: true, name: true, phone: true, email: true } },
        payments: { orderBy: { paidAt: "desc" } },
      },
      orderBy: { createdAt: "desc" },
    });
    let totalCollected = 0;
    for (const inv of all) totalCollected += inv.paidAmount;
    const oldMs = performance.now() - t0;

    // ---- NEW pattern ----
    const t1 = performance.now();
    const [pageRows, totals] = await Promise.all([
      getInvoiceListPage(garageId, { page: 1 }),
      getInvoiceTotals(garageId),
    ]);
    const newMs = performance.now() - t1;

    const rowsBytes = JSON.stringify(all).length;
    const speedup = oldMs / newMs;
    console.log(`BENCHMARK invoices=${all.length} old=${oldMs.toFixed(1)}ms new=${newMs.toFixed(1)}ms speedup=${speedup.toFixed(1)}x payloadKB=${(rowsBytes / 1024).toFixed(0)}`);

    // Correctness: SQL totals must match in-memory sums exactly.
    expect(totals.totalCount).toBe(INVOICE_COUNT);
    expect(totals.totalCollectedVnd).toBe(totalCollected);
    expect(pageRows.length).toBe(20);

    // Sanity: the new path must be meaningfully faster at this scale.
    expect(newMs).toBeLessThan(oldMs);
  }, 120_000);
});
