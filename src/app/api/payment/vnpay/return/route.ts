import { NextResponse } from "next/server";

import { processVnpayCallback } from "@/features/invoices/vnpay-service";

/**
 * VNPay return URL — the customer's browser is redirected here after payment.
 * This is a UX-only confirmation: the authoritative recording path is the IPN
 * webhook (same processing logic), and both are idempotent, so it is safe for
 * both of them to record — whichever arrives first wins, the other is a no-op.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const params = Object.fromEntries(url.searchParams.entries());

  let outcome;
  try {
    outcome = await processVnpayCallback(params);
  } catch (error) {
    console.error("[VNPay return] processing error:", error);
    return NextResponse.redirect(new URL("/hoa-don?payment=error&reason=processing", url.origin));
  }

  if (outcome.kind === "success") {
    return NextResponse.redirect(
      new URL(`/hoa-don?payment=success&invoiceId=${outcome.invoiceId}`, url.origin),
    );
  }
  if (outcome.kind === "failed") {
    return NextResponse.redirect(
      new URL(`/hoa-don?payment=error&invoiceId=${outcome.invoiceId}&code=${outcome.responseCode}`, url.origin),
    );
  }
  return NextResponse.redirect(
    new URL(`/hoa-don?payment=error&reason=${outcome.reason}`, url.origin),
  );
}
