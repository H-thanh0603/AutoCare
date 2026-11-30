import { formatVnd } from "@/lib/money";
import type { TopService } from "./reports-service";

interface Props {
  services: TopService[];
}

export function TopServices({ services }: Props) {
  if (services.length === 0) {
    return (
      <div className="rounded-xl border bg-white p-6 shadow-sm dark:bg-slate-950">
        <h3 className="mb-2 text-sm font-semibold">Top dịch vụ theo doanh thu</h3>
        <p className="text-muted-foreground text-sm italic">Chưa có dữ liệu.</p>
      </div>
    );
  }

  const maxRevenue = Math.max(...services.map((s) => s.revenue));

  return (
    <div className="rounded-xl border bg-white p-6 shadow-sm dark:bg-slate-950">
      <h3 className="mb-4 text-sm font-semibold">Top dịch vụ theo doanh thu</h3>

      <div className="space-y-3">
        {services.map((service, idx) => {
          const barWidth = maxRevenue > 0 ? (service.revenue / maxRevenue) * 100 : 0;
          return (
            <div key={idx} className="space-y-1">
              <div className="flex items-center justify-between text-sm">
                <span className="truncate font-medium">
                  {idx + 1}. {service.description}
                </span>
                <span className="ml-2 shrink-0 font-mono text-xs">
                  {formatVnd(service.revenue)}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                <div
                  className="h-full rounded-full bg-primary transition-all"
                  style={{ width: `${barWidth}%` }}
                />
              </div>
              <p className="text-muted-foreground text-xs">
                {service.orderCount} lệnh sửa chữa
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
