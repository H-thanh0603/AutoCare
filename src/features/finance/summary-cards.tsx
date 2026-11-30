import { TrendingUp, TrendingDown, DollarSign, AlertTriangle, Wallet, BarChart3 } from "lucide-react";
import { formatVnd } from "@/lib/money";
import type { FinancialSummary } from "./reports-service";

interface Props {
  summary: FinancialSummary;
}

function Card({
  title,
  value,
  subtitle,
  icon: Icon,
  trend,
  color,
}: {
  title: string;
  value: string;
  subtitle?: string;
  icon: React.ElementType;
  trend?: "up" | "down" | "neutral";
  color: string;
}) {
  const colorClasses: Record<string, string> = {
    emerald: "bg-emerald-50 text-emerald-600",
    blue: "bg-blue-50 text-blue-600",
    amber: "bg-amber-50 text-amber-600",
    red: "bg-red-50 text-red-600",
    violet: "bg-violet-50 text-violet-600",
    slate: "bg-slate-50 text-slate-600",
  };

  return (
    <div className="rounded-xl border bg-white p-4 shadow-sm dark:bg-slate-950">
      <div className="flex items-start justify-between">
        <div className="space-y-1">
          <p className="text-muted-foreground text-xs font-medium">{title}</p>
          <p className="text-xl font-bold tracking-tight">{value}</p>
          {subtitle && (
            <p className="text-muted-foreground flex items-center gap-1 text-xs">
              {trend === "up" && <TrendingUp className="size-3 text-emerald-500" />}
              {trend === "down" && <TrendingDown className="size-3 text-red-500" />}
              {subtitle}
            </p>
          )}
        </div>
        <div className={`rounded-lg p-2 ${colorClasses[color] ?? colorClasses.slate}`}>
          <Icon className="size-4" />
        </div>
      </div>
    </div>
  );
}

export function SummaryCards({ summary }: Props) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
      <Card
        title="Tổng thu"
        value={formatVnd(summary.netRevenue)}
        icon={DollarSign}
        color="emerald"
      />
      <Card
        title="Hoàn tiền"
        value={formatVnd(summary.totalRefunded)}
        icon={TrendingDown}
        color="red"
      />
      <Card
        title="Lợi nhuận ước tính"
        value={formatVnd(summary.estimatedProfit)}
        subtitle={
          summary.netRevenue > 0
            ? `Margin ${Math.round((summary.estimatedProfit / summary.netRevenue) * 100)}%`
            : undefined
        }
        trend={summary.estimatedProfit > 0 ? "up" : "down"}
        icon={BarChart3}
        color="blue"
      />
      <Card
        title="Giá vốn hàng bán"
        value={formatVnd(summary.estimatedCOGS)}
        icon={Wallet}
        color="amber"
      />
      <Card
        title="Công nợ phải thu"
        value={formatVnd(summary.outstandingBalance)}
        icon={AlertTriangle}
        color={summary.outstandingBalance > 0 ? "amber" : "emerald"}
      />
      <Card
        title="Quá hạn"
        value={formatVnd(summary.overdueBalance)}
        icon={AlertTriangle}
        color={summary.overdueBalance > 0 ? "red" : "emerald"}
      />
    </div>
  );
}
