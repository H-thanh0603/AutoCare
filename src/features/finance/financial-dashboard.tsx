"use client";

import { useState, useTransition } from "react";
import { RefreshCw } from "lucide-react";

import type { FinancialSummary, Period } from "./reports-service";
import { getFinancialSummaryAction } from "./actions";
import { SummaryCards } from "./summary-cards";
import { RevenueChart } from "./revenue-chart";
import { PaymentBreakdown } from "./payment-breakdown";
import { AgingReport } from "./aging-report";
import { TopServices } from "./top-services";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

interface Props {
  initialSummary: FinancialSummary;
}

const PERIOD_OPTIONS: { value: Period; label: string }[] = [
  { value: "7d", label: "7 ngày" },
  { value: "30d", label: "30 ngày" },
  { value: "quarter", label: "Quý" },
  { value: "year", label: "Năm" },
];

export function FinancialDashboard({ initialSummary }: Props) {
  const [summary, setSummary] = useState(initialSummary);
  const [period, setPeriod] = useState<Period>("30d");
  const [isPending, startTransition] = useTransition();

  function handlePeriodChange(newPeriod: Period) {
    setPeriod(newPeriod);
    startTransition(async () => {
      const result = await getFinancialSummaryAction(newPeriod);
      if (result.ok) {
        setSummary(result.data);
      } else {
        toast.error(result.message ?? "Lỗi tải dữ liệu tài chính.");
      }
    });
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Tổng quan tài chính</h1>
          <p className="text-muted-foreground text-sm">
            Phân tích doanh thu, chi phí và lợi nhuận garage
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex rounded-lg border p-0.5">
            {PERIOD_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                onClick={() => handlePeriodChange(opt.value)}
                disabled={isPending}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  period === opt.value
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-muted"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <Button
            variant="outline"
            size="sm"
            disabled={isPending}
            onClick={() => handlePeriodChange(period)}
          >
            <RefreshCw className={`size-3.5 ${isPending ? "animate-spin" : ""}`} />
          </Button>
        </div>
      </div>

      {/* Summary Cards */}
      <SummaryCards summary={summary} />

      {/* Charts Row */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <RevenueChart data={summary.revenueByPeriod} />
        </div>
        <div>
          <PaymentBreakdown methods={summary.paymentMethods} />
        </div>
      </div>

      {/* Bottom Row */}
      <div className="grid gap-6 lg:grid-cols-2">
        <AgingReport invoices={summary.agingInvoices} />
        <TopServices services={summary.topServices} />
      </div>
    </div>
  );
}
