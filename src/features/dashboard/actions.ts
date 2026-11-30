"use server";

import { getDashboardMetrics } from "@/features/dashboard/reports-service";
import { getSessionUser } from "@/lib/auth";
import { runAction } from "@/lib/errors";
import { requireGarageScope, requirePermission } from "@/lib/rbac";

export async function getDashboardMetricsAction() {
  return runAction(async () => {
    const user = requirePermission(await getSessionUser(), "report:read");
    const { garageId } = requireGarageScope(user);
    return getDashboardMetrics(garageId);
  });
}
