/**
 * VNPay payment-session lifecycle.
 *
 * Security invariants:
 * - Every payment session gets a globally unique `txnRef` persisted BEFORE the
 *   customer is sent to VNPay, so a callback can only ever resolve to the one
 *   garage+invoice that created it. (The previous design parsed the per-garage
 *   invoice code out of the reference — codes collide across garages, so a
 *   payment could be posted to the wrong tenant's invoice.)
 * - Recording happens inside one transaction with the invoice row locked, and
 *   the database enforces a unique index on the payment reference, so the
 *   browser return URL, the server-to-server IPN webhook, and any replays are
 *   all idempotent no matter how they race.
 * - Amounts are verified against the amount stored at session creation, and
 *   the invoice must be in a payable state.
 */

import { randomBytes } from "crypto";

import { InvoiceStatus, PaymentMethod, PaymentType } from "@/generated/prisma/enums";
import type { VerifyReturnUrl } from "vnpay";

import { AUDIT_ACTIONS, recordAudit } from "@/lib/audit";
import { addMoney } from "@/lib/money";
import { prisma } from "@/lib/prisma";
import { deriveInvoiceStatus } from "@/lib/transitions";
import { vnpay } from "@/lib/vnpay";

export type VnpayCallbackOutcome =
  | { kind: "success"; invoiceId: string; garageId: string; alreadyRecorded: boolean }
  | { kind: "failed"; invoiceId: string; garageId: string; responseCode: string }
  | { kind: "invalid"; reason: "bad-signature" | "unknown-txn" | "amount-mismatch" | "not-payable" };

function assertVnpayConfigured(): void {
  if (!process.env.VNPAY_TMN_CODE || !process.env.VNPAY_HASH_SECRET) {
    throw new Error("VNPay chưa được cấu hình (thiếu VNPAY_TMN_CODE/VNPAY_HASH_SECRET).");
  }
}

/**
 * Creates a pending transaction row and returns the unique reference to embed
 * in the VNPay payment URL.
 */
export async function createVnpayTransaction(input: {
  garageId: string;
  invoiceId: string;
  amount: number;
}): Promise<{ txnRef: string }> {
  assertVnpayConfigured();
  // 16 random hex chars are alphanumeric (VNPay rejects punctuation in txnRef)
  // and globally unique, so no cross-tenant lookup is ever ambiguous.
  const txnRef = `AC${Date.now()}${randomBytes(8).toString("hex")}`.slice(0, 100);
  await prisma.vnpayTransaction.create({
    data: {
      garageId: input.garageId,
      invoiceId: input.invoiceId,
      txnRef,
      amount: input.amount,
    },
  });
  return { txnRef };
}

/**
 * Verifies and records a VNPay callback (browser return URL or IPN webhook —
 * the verification and recording logic is identical; only the response
 * rendering differs).
 */
export async function processVnpayCallback(
  query: Record<string, string>,
): Promise<VnpayCallbackOutcome> {
  assertVnpayConfigured();

  const result = vnpay.verifyIpnCall(query as never) as VerifyReturnUrl;
  if (!result.isVerified) {
    return { kind: "invalid", reason: "bad-signature" };
  }

  const txnRef = String(result.vnp_TxnRef ?? "");
  const txn = txnRef
    ? await prisma.vnpayTransaction.findUnique({ where: { txnRef } })
    : null;
  if (!txn) {
    return { kind: "invalid", reason: "unknown-txn" };
  }

  if (!result.isSuccess) {
    await prisma.vnpayTransaction.update({
      where: { id: txn.id },
      data: { status: "FAILED", responseCode: String(result.vnp_ResponseCode ?? "") },
    });
    return {
      kind: "failed",
      invoiceId: txn.invoiceId,
      garageId: txn.garageId,
      responseCode: String(result.vnp_ResponseCode ?? "unknown"),
    };
  }

  // The library returns vnp_Amount already divided by 100.
  const paidAmountVnd = Number(result.vnp_Amount);
  if (!Number.isInteger(paidAmountVnd) || paidAmountVnd !== txn.amount) {
    return { kind: "invalid", reason: "amount-mismatch" };
  }

  return prisma.$transaction(async (tx) => {
    // Lock the invoice first so concurrent return+IPN calls serialize here.
    await tx.$queryRaw`SELECT id FROM "invoices" WHERE id = ${txn.invoiceId} FOR UPDATE`;

    const invoice = await tx.invoice.findUnique({ where: { id: txn.invoiceId } });
    if (!invoice || invoice.garageId !== txn.garageId) {
      return { kind: "invalid", reason: "unknown-txn" } as const;
    }

    // Idempotency inside the lock: an already-recorded reference is a replay.
    const existing = await tx.payment.findFirst({
      where: { invoiceId: invoice.id, reference: txnRef },
    });
    if (existing) {
      await tx.vnpayTransaction.update({
        where: { id: txn.id },
        data: { status: "COMPLETED", responseCode: String(result.vnp_ResponseCode ?? "") },
      });
      return { kind: "success", invoiceId: invoice.id, garageId: txn.garageId, alreadyRecorded: true } as const;
    }

    const payable =
      invoice.status === InvoiceStatus.ISSUED ||
      invoice.status === InvoiceStatus.PARTIALLY_PAID ||
      invoice.status === InvoiceStatus.OVERDUE;
    if (!payable) {
      return { kind: "invalid", reason: "not-payable" } as const;
    }

    // The full amount the customer actually paid is recorded on the Payment
    // row (an overpayment is visible in the ledger and must be refunded);
    // invoice.paidAmount is capped at the invoice total.
    const newPaidAmount = Math.min(addMoney(invoice.paidAmount, paidAmountVnd), invoice.totalAmount);
    const newStatus = deriveInvoiceStatus({
      totalAmount: invoice.totalAmount,
      paidAmount: newPaidAmount,
      current: invoice.status,
    });

    const payment = await tx.payment.create({
      data: {
        garageId: txn.garageId,
        invoiceId: invoice.id,
        type: PaymentType.PAYMENT,
        method: PaymentMethod.VNPAY,
        amount: paidAmountVnd,
        reference: txnRef,
        note: `Thanh toán qua VNPay${result.vnp_BankCode ? ` - ${result.vnp_BankCode}` : ""}`,
      },
    });

    await tx.invoice.update({
      where: { id: invoice.id },
      data: { paidAmount: newPaidAmount, status: newStatus },
    });

    await tx.vnpayTransaction.update({
      where: { id: txn.id },
      data: { status: "COMPLETED", responseCode: String(result.vnp_ResponseCode ?? "") },
    });

    await recordAudit(
      {
        action: AUDIT_ACTIONS.PAYMENT_RECORDED,
        entityType: "Payment",
        entityId: payment.id,
        garageId: txn.garageId,
        actorUserId: null,
        after: {
          invoiceId: invoice.id,
          amount: paidAmountVnd,
          method: PaymentMethod.VNPAY,
          reference: txnRef,
          newPaidAmount,
          newStatus,
        },
        metadata: { channel: "vnpay", bankCode: result.vnp_BankCode ?? null },
      },
      tx,
    );

    return { kind: "success", invoiceId: invoice.id, garageId: txn.garageId, alreadyRecorded: false } as const;
  });
}
