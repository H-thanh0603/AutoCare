import { NextResponse } from "next/server";

import { processVnpayCallback } from "@/features/invoices/vnpay-service";

/**
 * VNPay IPN (server-to-server) webhook — the authoritative payment-recording
 * path. Unlike the browser return URL, this is guaranteed delivery: a customer
 * who closes their browser right after paying still gets their invoice settled.
 *
 * Response codes follow the VNPay IPN spec.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const params = Object.fromEntries(url.searchParams.entries());

  try {
    const outcome = await processVnpayCallback(params);

    switch (outcome.kind) {
      case "success":
        // '00' = confirmed (also correct for replays: the payment exists).
        return NextResponse.json({ RspCode: "00", Message: "Confirm Success" });
      case "failed":
        return NextResponse.json({ RspCode: "00", Message: "Confirm Success" });
      case "invalid":
        if (outcome.reason === "bad-signature") {
          return NextResponse.json({ RspCode: "97", Message: "Invalid Checksum" });
        }
        if (outcome.reason === "unknown-txn") {
          return NextResponse.json({ RspCode: "01", Message: "Order not found" });
        }
        if (outcome.reason === "amount-mismatch") {
          return NextResponse.json({ RspCode: "04", Message: "Invalid Amount" });
        }
        return NextResponse.json({ RspCode: "02", Message: "Order already confirmed" });
    }
  } catch (error) {
    console.error("[VNPay IPN] processing error:", error);
    return NextResponse.json({ RspCode: "99", Message: "Unknown error" });
  }
}
