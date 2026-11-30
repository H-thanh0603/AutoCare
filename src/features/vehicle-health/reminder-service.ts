/**
 * Maintenance reminder generation.
 *
 * Replaces the earlier flat heuristic ("every car drives 20 km/day, service
 * every 5,000 km") with reminders driven by the actual maintenance record:
 * garages record `nextDueMileageKm` / `nextDueDate` when they finish a job, and
 * each vehicle's usage rate is estimated from its own odometer history instead
 * of a one-size-fits-all constant.
 *
 * Safety invariant: notifications are only ever created for a portal USER
 * account. A customer record without a linked user must never be written into
 * `Notification.userId` (the FK points at users, and the old fallback to the
 * customer id crashed the whole job mid-run).
 */

import { prisma } from "@/lib/prisma";

export interface ServiceReminderDTO {
  vehicleId: string;
  licensePlate: string;
  ownerName: string | null;
  hasPortalAccount: boolean;
  currentKm: number | null;
  dueMileageKm: number | null;
  dueDate: Date | null;
  /** Estimated km/day from this vehicle's own odometer history. */
  usageKmPerDay: number;
  daysUntilDue: number;
  overdue: boolean;
  recommendation: string;
}

/** Fallback usage when a vehicle has insufficient odometer history. */
const DEFAULT_USAGE_KM_PER_DAY = 20;
/** Remind when due within this window (or overdue). */
const REMIND_WINDOW_DAYS = 15;
/** Also remind when fewer km than this remain, whatever the date estimate. */
const REMIND_WINDOW_KM = 500;

function startOfToday(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

/**
 * Estimates km/day from the vehicle's own history: odometer delta between the
 * last recorded service and the current reading, over elapsed days. Falls back
 * to a conservative default when history is missing or implausible.
 */
function estimateUsageKmPerDay(input: {
  currentKm: number | null;
  lastServiceKm: number | null;
  daysSinceLastService: number | null;
}): number {
  const { currentKm, lastServiceKm, daysSinceLastService } = input;
  if (
    currentKm != null &&
    lastServiceKm != null &&
    daysSinceLastService != null &&
    daysSinceLastService >= 7 &&
    currentKm > lastServiceKm
  ) {
    const rate = (currentKm - lastServiceKm) / daysSinceLastService;
    // Guard against odometer noise: cap at a plausible daily range.
    if (rate >= 1 && rate <= 500) return rate;
  }
  return DEFAULT_USAGE_KM_PER_DAY;
}

export async function generateVehicleServiceReminders(garageId: string): Promise<{
  remindersCount: number;
  notificationsCreated: number;
  reminders: ServiceReminderDTO[];
}> {
  const vehicles = await prisma.vehicle.findMany({
    where: {
      deletedAt: null,
      ownerships: {
        some: { isCurrent: true, endedAt: null, customer: { garageId, deletedAt: null } },
      },
    },
    include: {
      ownerships: {
        where: { isCurrent: true },
        include: { customer: { select: { id: true, name: true, userId: true } } },
      },
      maintenance: {
        where: { OR: [{ nextDueMileageKm: { not: null } }, { nextDueDate: { not: null } }] },
        orderBy: { performedAt: "desc" },
        take: 1,
      },
    },
  });

  const now = Date.now();
  const reminders: ServiceReminderDTO[] = [];

  for (const v of vehicles) {
    const owner = v.ownerships[0]?.customer ?? null;
    const record = v.maintenance[0] ?? null;
    if (!record) continue; // no next-due information recorded yet — nothing to project

    const currentKm = v.currentKm ?? null;
    const daysSinceService = Math.max(0, (now - record.performedAt.getTime()) / 86_400_000);
    const usageKmPerDay = estimateUsageKmPerDay({
      currentKm,
      lastServiceKm: record.mileageKm,
      daysSinceLastService: daysSinceService,
    });

    // Candidate due-days from the mileage projection and/or the due date.
    const candidates: number[] = [];
    if (record.nextDueMileageKm != null && currentKm != null) {
      const remainingKm = record.nextDueMileageKm - currentKm;
      candidates.push(remainingKm / usageKmPerDay);
    }
    if (record.nextDueDate != null) {
      candidates.push((record.nextDueDate.getTime() - now) / 86_400_000);
    }
    if (candidates.length === 0) continue;

    const daysUntilDue = Math.ceil(Math.min(...candidates));
    const kmRemaining =
      record.nextDueMileageKm != null && currentKm != null
        ? record.nextDueMileageKm - currentKm
        : null;
    const overdue = daysUntilDue <= 0 || (kmRemaining != null && kmRemaining <= 0);

    const withinWindow =
      overdue || daysUntilDue <= REMIND_WINDOW_DAYS || (kmRemaining != null && kmRemaining <= REMIND_WINDOW_KM);
    if (!withinWindow) continue;

    const parts: string[] = [];
    if (record.nextDueMileageKm != null) {
      parts.push(`mốc ${record.nextDueMileageKm.toLocaleString("vi-VN")} km`);
    }
    if (record.nextDueDate != null) {
      parts.push(`ngày ${record.nextDueDate.toLocaleDateString("vi-VN")}`);
    }

    reminders.push({
      vehicleId: v.id,
      licensePlate: v.licensePlate,
      ownerName: owner?.name ?? null,
      hasPortalAccount: Boolean(owner?.userId),
      currentKm,
      dueMileageKm: record.nextDueMileageKm,
      dueDate: record.nextDueDate,
      usageKmPerDay: Math.round(usageKmPerDay * 10) / 10,
      daysUntilDue,
      overdue,
      recommendation: overdue
        ? `Xe đã quá hạn bảo dưỡng (${parts.join(" / ")}).`
        : `Sắp tới hạn bảo dưỡng ${parts.join(" / ")} — còn khoảng ${daysUntilDue} ngày.`,
    });
  }

  // Notify only owners with a linked portal account — never fall back to a
  // customer id (wrong entity, FK violation). Dedupe in one query, insert in
  // one batch, always with garageId for tenant-scoped auditing.
  const targets = reminders
    .map((r) => {
      const v = vehicles.find((veh) => veh.id === r.vehicleId);
      const userId = v?.ownerships[0]?.customer.userId ?? null;
      return userId ? { reminder: r, userId } : null;
    })
    .filter((t): t is { reminder: ServiceReminderDTO; userId: string } => t !== null);

  let notificationsCreated = 0;
  if (targets.length > 0) {
    const todayStart = startOfToday();
    const existingToday = await prisma.notification.findMany({
      where: {
        userId: { in: targets.map((t) => t.userId) },
        createdAt: { gte: todayStart },
        title: { contains: "Nhắc lịch bảo dưỡng" },
      },
      select: { userId: true, title: true },
    });
    const alreadyNotified = new Set(existingToday.map((n) => `${n.userId}:${n.title}`));

    const rows = targets
      .map(({ reminder, userId }) => {
        const title = `Nhắc lịch bảo dưỡng xe ${reminder.licensePlate}`;
        if (alreadyNotified.has(`${userId}:${title}`)) return null;
        return {
          userId,
          garageId,
          type: "MAINTENANCE_REMINDER" as const,
          title,
          body: reminder.overdue
            ? `Xe ${reminder.licensePlate} của bạn đã quá hạn bảo dưỡng. Hãy đặt lịch sớm để đảm bảo an toàn.`
            : `Xe ${reminder.licensePlate} của bạn sắp tới hạn bảo dưỡng (còn ~${reminder.daysUntilDue} ngày). Đặt lịch ngay trên AutoCare!`,
          data: { href: "/tai-khoan/lich-hen/moi", vehicleId: reminder.vehicleId },
        };
      })
      .filter((r): r is NonNullable<typeof r> => r !== null);

    if (rows.length > 0) {
      const result = await prisma.notification.createMany({ data: rows });
      notificationsCreated = result.count;
    }
  }

  return {
    remindersCount: reminders.length,
    notificationsCreated,
    reminders,
  };
}
