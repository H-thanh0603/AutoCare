/**
 * VNPay callback regression tests (audit finding C2).
 *
 * Signs callback params with the same library routine VNPay/the verify path
 * uses, so these exercise real signature verification — not mocks.
 */

import { createHmac } from "crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildPaymentUrlSearchParams } from "vnpay";

const TEST_SECRET = "TESTSECRET0123456789ABCDEFGHIJ";
process.env.VNPAY_TMN_CODE = process.env.VNPAY_TMN_CODE || "TESTTMN";
process.env.VNPAY_HASH_SECRET = TEST_SECRET;

const { prisma } = await import("@/lib/prisma");
const { createVnpayTransaction, processVnpayCallback } = await import("@/features/invoices/vnpay-service");

const PREFIX = `test-vnpay-${Date.now()}`;

let garageId: string;
let customerId: string;

function signedCallback(params: Record<string, string>): Record<string, string> {
  const searchParams = buildPaymentUrlSearchParams({ ...params });
  const secureHash = createHmac("sha512", TEST_SECRET)
    .update(Buffer.from(searchParams.toString(), "utf-8"))
    .digest("hex");
  return { ...params, vnp_SecureHash: secureHash };
}

async function createIssuedInvoice(code: string, total: number) {
  return prisma.invoice.create({
    data: {
      garageId,
      code,
      customerId,
      status: "ISSUED",
      subtotal: total,
      totalAmount: total,
      paidAmount: 0,
      issuedAt: new Date(),
    },
  });
}

beforeAll(async () => {
  const garage = await prisma.garage.create({ data: { name: `${PREFIX}-garage`, phone: "0900000000" } });
  garageId = garage.id;
  const customer = await prisma.customer.create({ data: { garageId, name: "VNPay Cust", phone: PREFIX } });
  customerId = customer.id;
});

afterAll(async () => {
  await prisma.payment.deleteMany({ where: { garageId } });
  await prisma.vnpayTransaction.deleteMany({ where: { garageId } });
  await prisma.invoiceItem.deleteMany({ where: { invoice: { garageId } } });
  await prisma.invoice.deleteMany({ where: { garageId } });
  await prisma.auditLog.deleteMany({ where: { garageId } });
  await prisma.customer.deleteMany({ where: { garageId } });
  await prisma.repairOrderSequence.deleteMany({ where: { garageId } });
  await prisma.garage.deleteMany({ where: { id: garageId } });
});

describe("C2 — VNPay callback processing", () => {
  it("records a validly signed successful payment exactly once, even when replayed", async () => {
    const invoice = await createIssuedInvoice(`INV-VN1-${Date.now()}`, 1000000);
    const { txnRef } = await createVnpayTransaction({ garageId, invoiceId: invoice.id, amount: 1000000 });

    const callback = signedCallback({
      vnp_Amount: String(1000000 * 100),
      vnp_BankCode: "NCB",
      vnp_BankTranNo: "VNP123456",
      vnp_CardType: "ATM",
      vnp_OrderInfo: `Thanh toan hoa don ${invoice.code}`,
      vnp_PayDate: "20260829120000",
      vnp_ResponseCode: "00",
      vnp_TmnCode: "TESTTMN",
      vnp_TransactionNo: "999888",
      vnp_TransactionStatus: "00",
      vnp_TxnRef: txnRef,
    });

    const first = await processVnpayCallback(callback);
    expect(first.kind).toBe("success");
    if (first.kind === "success") expect(first.alreadyRecorded).toBe(false);

    const afterFirst = await prisma.invoice.findUniqueOrThrow({ where: { id: invoice.id } });
    expect(afterFirst.paidAmount).toBe(1000000);
    expect(afterFirst.status).toBe("PAID");

    // Replay (browser return + IPN race, or VNPay retry): exactly one payment row.
    const replay = await processVnpayCallback(callback);
    expect(replay.kind).toBe("success");
    if (replay.kind === "success") expect(replay.alreadyRecorded).toBe(true);

    const paymentCount = await prisma.payment.count({ where: { invoiceId: invoice.id, reference: txnRef } });
    expect(paymentCount).toBe(1);

    const txn = await prisma.vnpayTransaction.findUniqueOrThrow({ where: { txnRef } });
    expect(txn.status).toBe("COMPLETED");
  });

  it("rejects a tampered signature and records nothing", async () => {
    const invoice = await createIssuedInvoice(`INV-VN2-${Date.now()}`, 500000);
    const { txnRef } = await createVnpayTransaction({ garageId, invoiceId: invoice.id, amount: 500000 });

    const outcome = await processVnpayCallback({
      vnp_Amount: String(500000 * 100),
      vnp_ResponseCode: "00",
      vnp_TransactionStatus: "00",
      vnp_TxnRef: txnRef,
      vnp_SecureHash: "deadbeef".repeat(8),
    });

    expect(outcome.kind).toBe("invalid");
    if (outcome.kind === "invalid") expect(outcome.reason).toBe("bad-signature");
    expect(await prisma.payment.count({ where: { invoiceId: invoice.id } })).toBe(0);
  });

  it("rejects a validly signed callback whose amount does not match the session", async () => {
    const invoice = await createIssuedInvoice(`INV-VN3-${Date.now()}`, 500000);
    const { txnRef } = await createVnpayTransaction({ garageId, invoiceId: invoice.id, amount: 500000 });

    // Signature is valid for these params, but the amount is not what the
    // session was created for — a tamper/redirection attempt.
    const callback = signedCallback({
      vnp_Amount: String(1000 * 100),
      vnp_ResponseCode: "00",
      vnp_TransactionStatus: "00",
      vnp_TxnRef: txnRef,
    });

    const outcome = await processVnpayCallback(callback);
    expect(outcome.kind).toBe("invalid");
    if (outcome.kind === "invalid") expect(outcome.reason).toBe("amount-mismatch");
    expect(await prisma.payment.count({ where: { invoiceId: invoice.id } })).toBe(0);
  });

  it("marks the session FAILED for an unsuccessful payment and records nothing", async () => {
    const invoice = await createIssuedInvoice(`INV-VN4-${Date.now()}`, 500000);
    const { txnRef } = await createVnpayTransaction({ garageId, invoiceId: invoice.id, amount: 500000 });

    const callback = signedCallback({
      vnp_Amount: String(500000 * 100),
      vnp_ResponseCode: "24", // customer cancelled
      vnp_TransactionStatus: "02",
      vnp_TxnRef: txnRef,
    });

    const outcome = await processVnpayCallback(callback);
    expect(outcome.kind).toBe("failed");
    expect(await prisma.payment.count({ where: { invoiceId: invoice.id } })).toBe(0);

    const txn = await prisma.vnpayTransaction.findUniqueOrThrow({ where: { txnRef } });
    expect(txn.status).toBe("FAILED");
    expect(txn.responseCode).toBe("24");
  });

  it("refuses payment on a DRAFT invoice even with a valid signature", async () => {
    const invoice = await prisma.invoice.create({
      data: {
        garageId,
        code: `INV-VN5-${Date.now()}`,
        customerId,
        status: "DRAFT",
        subtotal: 500000,
        totalAmount: 500000,
        paidAmount: 0,
      },
    });
    const { txnRef } = await createVnpayTransaction({ garageId, invoiceId: invoice.id, amount: 500000 });

    const callback = signedCallback({
      vnp_Amount: String(500000 * 100),
      vnp_ResponseCode: "00",
      vnp_TransactionStatus: "00",
      vnp_TxnRef: txnRef,
    });

    const outcome = await processVnpayCallback(callback);
    expect(outcome.kind).toBe("invalid");
    if (outcome.kind === "invalid") expect(outcome.reason).toBe("not-payable");
    expect(await prisma.payment.count({ where: { invoiceId: invoice.id } })).toBe(0);
  });
});
