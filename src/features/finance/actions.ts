"use server";

import { getSessionUser } from "@/lib/auth";
import { runAction } from "@/lib/errors";
import { requireGarageScope, requirePermission } from "@/lib/rbac";
import { getFinancialSummary, type Period } from "./reports-service";

export async function getFinancialSummaryAction(period: Period = "30d") {
  return runAction(async () => {
    const user = requirePermission(await getSessionUser(), "report:read");
    const { garageId } = requireGarageScope(user);
    return getFinancialSummary(garageId, period);
  });
}
