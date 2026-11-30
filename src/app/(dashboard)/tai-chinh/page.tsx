import type { Metadata } from "next";
import { requireStaffPage } from "@/features/auth/guards";
import { requirePermission } from "@/lib/rbac";
import { getSessionUser } from "@/lib/auth";
import { getFinancialSummary } from "@/features/finance/reports-service";
import { FinancialDashboard } from "@/features/finance/financial-dashboard";

export const metadata: Metadata = {
  title: "Tài chính",
};

export default async function FinancePage() {
  const pathname = "/tai-chinh";
  const { garageId } = await requireStaffPage(pathname);

  requirePermission(await getSessionUser(), "report:read");

  const summary = await getFinancialSummary(garageId, "30d");

  return <FinancialDashboard initialSummary={summary} />;
}
