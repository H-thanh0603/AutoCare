import { NextResponse } from "next/server";
import { renderToStream } from "@react-pdf/renderer";
import React from "react";
import { getSessionUser } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { assertRateLimit, getClientIp } from "@/lib/rate-limit";
import { requireGarageScope, requirePermission } from "@/lib/rbac";
import { getInvoiceById } from "@/features/invoices/service";
import { InvoiceDocument } from "@/lib/pdf/invoice-document";
import { numberToVietnameseWords } from "@/lib/pdf/number-to-words";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const clientIp = getClientIp(request);
    await assertRateLimit({
      identifier: `pdf-invoice:${clientIp}`,
      maxRequests: 20,
      windowMs: 60_000,
    });

    const user = requirePermission(await getSessionUser(), "invoice:read");
    const { garageId } = requireGarageScope(user);
    const { id } = await params;

    const invoice = await getInvoiceById(id, garageId);

    if (invoice.status === "DRAFT") {
      throw new AppError("BUSINESS_RULE_VIOLATION", "Hóa đơn nháp chưa được phát hành, không thể xuất PDF.", 400);
    }

    const taxRatePercent =
      typeof invoice.garage.settings === "object" && invoice.garage.settings !== null
        ? Number((invoice.garage.settings as Record<string, unknown>).taxPercent) || 8
        : 8;

    const docProps = {
      invoice: {
        code: invoice.code,
        invoiceFormSymbol: invoice.invoiceFormSymbol,
        invoiceSerial: invoice.invoiceSerial,
        subtotal: invoice.subtotal,
        discountAmount: invoice.discountAmount,
        taxAmount: invoice.taxAmount,
        totalAmount: invoice.totalAmount,
        paidAmount: invoice.paidAmount,
        issuedAt: invoice.issuedAt,
        createdAt: invoice.createdAt,
      },
      garage: {
        name: invoice.garage.name,
        address: invoice.garage.address,
        phone: invoice.garage.phone,
        email: invoice.garage.email,
        taxCode: invoice.garage.taxCode,
      },
      customer: {
        name: invoice.customer.name,
        address: invoice.customer.address,
        phone: invoice.customer.phone,
        email: invoice.customer.email,
      },
      items: invoice.items.map((item) => ({
        sortOrder: item.sortOrder,
        description: item.description,
        unit: "Lần",
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        discountAmount: item.discountAmount,
        totalAmount: item.totalAmount,
      })),
      totalInWords: numberToVietnameseWords(invoice.totalAmount),
      taxRatePercent,
    };

    const stream = await renderToStream(
      React.createElement(InvoiceDocument, docProps) as Parameters<
        typeof renderToStream
      >[0],
    );

    return new Response(stream as unknown as ReadableStream<Uint8Array>, {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="Hoa_Don_${invoice.code}.pdf"`,
      },
    });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.httpStatus },
      );
    }
    console.error("Failed to generate invoice PDF:", error);
    return NextResponse.json(
      { error: "Lỗi trong quá trình xuất PDF hóa đơn" },
      { status: 500 },
    );
  }
}
