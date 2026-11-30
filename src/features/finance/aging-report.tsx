import { AlertTriangle } from "lucide-react";
import { formatVnd } from "@/lib/money";
import type { AgingInvoice } from "./reports-service";

interface Props {
  invoices: AgingInvoice[];
}

function OverdueBadge({ days }: { days: number }) {
  if (days <= 0) return null;

  let color = "bg-amber-100 text-amber-700";
  if (days > 30) color = "bg-red-100 text-red-700";
  else if (days > 14) color = "bg-orange-100 text-orange-700";

  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${color}`}>
      {days} ngày
    </span>
  );
}

export function AgingReport({ invoices }: Props) {
  if (invoices.length === 0) {
    return (
      <div className="rounded-xl border bg-white p-6 shadow-sm dark:bg-slate-950">
        <h3 className="mb-2 text-sm font-semibold">Công nợ quá hạn</h3>
        <p className="text-muted-foreground text-sm italic">Không có hóa đơn quá hạn.</p>
      </div>
    );
  }

  const overdueInvoices = invoices.filter((i) => i.daysOverdue > 0);
  const totalOverdue = overdueInvoices.reduce((s, i) => s + i.balance, 0);

  return (
    <div className="rounded-xl border bg-white p-6 shadow-sm dark:bg-slate-950">
      <div className="mb-4 flex items-center justify-between">
        <h3 className="text-sm font-semibold">Công nợ quá hạn</h3>
        {totalOverdue > 0 && (
          <div className="flex items-center gap-1 text-xs text-red-600">
            <AlertTriangle className="size-3" />
            {formatVnd(totalOverdue)}
          </div>
        )}
      </div>

      <div className="space-y-3">
        {invoices.slice(0, 8).map((inv) => (
          <div
            key={inv.id}
            className="flex items-center justify-between gap-3 rounded-lg border p-3"
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-medium">{inv.code}</span>
                <OverdueBadge days={inv.daysOverdue} />
              </div>
              <p className="text-muted-foreground mt-0.5 truncate text-xs">
                {inv.customerName} · {inv.vehiclePlate}
              </p>
            </div>
            <div className="text-right">
              <p className="text-sm font-semibold">{formatVnd(inv.balance)}</p>
              <p className="text-muted-foreground text-xs">
                / {formatVnd(inv.totalAmount)}
              </p>
            </div>
          </div>
        ))}

        {invoices.length > 8 && (
          <p className="text-muted-foreground text-center text-xs">
            và {invoices.length - 8} hóa đơn khác...
          </p>
        )}
      </div>
    </div>
  );
}
