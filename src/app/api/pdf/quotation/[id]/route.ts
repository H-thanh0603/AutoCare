import { NextResponse } from "next/server";
import { renderToStream } from "@react-pdf/renderer";
import { QuotationDocument, type QuotationDocumentProps } from "@/lib/pdf/quotation-document";
import React from "react";
import { getSessionUser } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { assertRateLimit, getClientIp } from "@/lib/rate-limit";
import { requireGarageScope, requirePermission } from "@/lib/rbac";
import { prisma } from "@/lib/prisma";
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const clientIp = getClientIp(request);
    await assertRateLimit({ identifier: `pdf-quotation:${clientIp}`, maxRequests: 20, windowMs: 60_000 });

    const user = requirePermission(await getSessionUser(), "quotation:read");
    const { garageId } = requireGarageScope(user);

    const { id } = await params;

    // Always scoped by garage: quotation ids are enumerable uuids, but the
    // tenant filter is what makes this route safe against cross-garage IDOR.
    const garage = await prisma.garage.findUnique({ where: { id: garageId }, select: { name: true } });

    const record = await prisma.quotation.findFirst({
      where: { id, garageId },
      include: {
        repairOrder: {
          select: {
            code: true,
            customer: { select: { name: true } },
            vehicle: { select: { licensePlate: true } },
          },
        },
        items: { orderBy: { sortOrder: "asc" } },
      },
    });

    if (!record) {
      return NextResponse.json({ error: "Không tìm thấy báo giá." }, { status: 404 });
    }

    const quotation: QuotationDocumentProps = {
      quotationId: `${record.repairOrder.code}-V${record.versionNo}`,
      customerName: record.repairOrder.customer.name,
      vehiclePlate: record.repairOrder.vehicle.licensePlate,
      date: record.createdAt.toLocaleDateString("vi-VN"),
      garageName: garage?.name ?? "AutoCare",
      items: record.items.map((item) => ({
        id: item.id,
        name: item.description,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        total: item.totalAmount,
      })),
      totalAmount: record.totalAmount,
    };

    const stream = await renderToStream(
      React.createElement(QuotationDocument, quotation) as Parameters<
        typeof renderToStream
      >[0],
    );

    return new Response(stream as unknown as ReadableStream<Uint8Array>, {
      headers: {
        "Content-Type": "application/pdf",
        // Force download or inline view
        "Content-Disposition": `inline; filename="Bao_Gia_${id}.pdf"`,
      },
    });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.message }, { status: error.httpStatus });
    }
    console.error("Failed to generate PDF:", error);
    return NextResponse.json(
      { error: "Lỗi trong quá trình xuất PDF" },
      { status: 500 }
    );
  }
}
