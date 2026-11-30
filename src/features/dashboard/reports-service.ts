import { InvoiceStatus, RepairOrderStatus } from "@/generated/prisma/enums";
import { addMoney, subtractMoney } from "@/lib/money";
import { prisma } from "@/lib/prisma";
import { createTtlCache } from "@/lib/ttl-cache";

export interface DashboardMetricsDTO {
  todayAppointmentsCount: number;
  activeRepairOrdersCount: number;
  monthlyRevenueVnd: number;
  pendingBalanceVnd: number;
  lowStockPartsCount: number;
  recentRepairOrders: Array<{
    id: string;
    code: string;
    status: RepairOrderStatus;
    receivedAt: Date;
    vehiclePlate: string;
    vehicleModel: string;
    customerName: string;
  }>;
}

const dashboardCache = createTtlCache<DashboardMetricsDTO>(30_000);

export async function getDashboardMetrics(garageId: string): Promise<DashboardMetricsDTO> {
  return dashboardCache.getOrSet(`metrics:${garageId}`, () => computeDashboardMetrics(garageId));
}

async function computeDashboardMetrics(garageId: string): Promise<DashboardMetricsDTO> {
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  const endOfDay = new Date();
  endOfDay.setHours(23, 59, 59, 999);

  const startOfMonth = new Date(startOfDay.getFullYear(), startOfDay.getMonth(), 1);

  const [
    todayAppointmentsCount,
    activeRepairOrdersCount,
    monthlyPayments,
    unpaidInvoices,
    parts,
    recentOrders,
  ] = await Promise.all([
    // Today's appointments count
    prisma.appointment.count({
      where: {
        garageId,
        scheduledAt: { gte: startOfDay, lte: endOfDay },
        status: { in: ["PENDING", "CONFIRMED", "ARRIVED"] },
      },
    }),

    // Active repair orders count
    prisma.repairOrder.count({
      where: {
        garageId,
        status: {
          in: [
            "RECEIVED",
            "INSPECTING",
            "WAITING_CUSTOMER_APPROVAL",
            "WAITING_PARTS",
            "IN_PROGRESS",
            "QUALITY_CHECK",
            "READY_FOR_DELIVERY",
          ],
        },
      },
    }),

    // Monthly payments
    prisma.payment.findMany({
      where: {
        garageId,
        paidAt: { gte: startOfMonth },
      },
      select: { amount: true, type: true },
    }),

    // Unpaid/Pending invoices
    prisma.invoice.findMany({
      where: {
        garageId,
        status: { in: ["ISSUED", "PARTIALLY_PAID", "OVERDUE"] },
      },
      select: { totalAmount: true, paidAmount: true },
    }),

    // Active parts for low-stock calculation
    prisma.part.findMany({
      where: { garageId, isActive: true },
      select: { quantityInStock: true, lowStockThreshold: true },
    }),

    // Recent 5 repair orders
    prisma.repairOrder.findMany({
      where: { garageId },
      include: {
        vehicle: { select: { licensePlate: true, brand: true, model: true } },
        customer: { select: { name: true } },
      },
      orderBy: { receivedAt: "desc" },
      take: 5,
    }),
  ]);

  let monthlyRevenueVnd = 0;
  for (const p of monthlyPayments) {
    if (p.type === "PAYMENT" || p.type === "DEPOSIT") {
      monthlyRevenueVnd = addMoney(monthlyRevenueVnd, p.amount);
    } else if (p.type === "REFUND") {
      monthlyRevenueVnd = Math.max(0, subtractMoney(monthlyRevenueVnd, p.amount));
    }
  }

  let pendingBalanceVnd = 0;
  for (const inv of unpaidInvoices) {
    const due = Math.max(0, subtractMoney(inv.totalAmount, inv.paidAmount));
    pendingBalanceVnd = addMoney(pendingBalanceVnd, due);
  }

  const lowStockPartsCount = parts.filter((p) => p.quantityInStock <= p.lowStockThreshold).length;

  return {
    todayAppointmentsCount,
    activeRepairOrdersCount,
    monthlyRevenueVnd,
    pendingBalanceVnd,
    lowStockPartsCount,
    recentRepairOrders: recentOrders.map((ro) => ({
      id: ro.id,
      code: ro.code,
      status: ro.status,
      receivedAt: ro.receivedAt,
      vehiclePlate: ro.vehicle.licensePlate,
      vehicleModel: `${ro.vehicle.brand} ${ro.vehicle.model}`.trim(),
      customerName: ro.customer.name,
    })),
  };
}

