"use client";

import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { formatVnd } from "@/lib/money";
import type { RevenueByPeriod } from "./reports-service";

interface Props {
  data: RevenueByPeriod[];
}

function CustomTooltip({ active, payload, label }: { active?: boolean; payload?: Array<{ value: number }>; label?: string }) {
  if (!active || !payload?.length) return null;

  return (
    <div className="rounded-lg border bg-white p-3 shadow-lg dark:bg-slate-950">
      <p className="text-muted-foreground mb-1 text-xs">{label}</p>
      <p className="text-sm font-semibold">{formatVnd(payload[0].value)}</p>
    </div>
  );
}

export function RevenueChart({ data }: Props) {
  if (data.length === 0) {
    return (
      <div className="rounded-xl border bg-white p-6 shadow-sm dark:bg-slate-950">
        <h3 className="mb-2 text-sm font-semibold">Doanh thu theo ngày</h3>
        <p className="text-muted-foreground text-sm italic">Chưa có dữ liệu trong khoảng thời gian này.</p>
      </div>
    );
  }

  return (
    <div className="rounded-xl border bg-white p-6 shadow-sm dark:bg-slate-950">
      <h3 className="mb-4 text-sm font-semibold">Doanh thu theo ngày</h3>
      <div className="h-72">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="colorNet" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#2563eb" stopOpacity={0.2} />
                <stop offset="95%" stopColor="#2563eb" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
            <XAxis
              dataKey="date"
              tick={{ fontSize: 11, fill: "#94a3b8" }}
              tickFormatter={(v: string) => v.slice(5)}
            />
            <YAxis
              tick={{ fontSize: 11, fill: "#94a3b8" }}
              tickFormatter={(v: number) => `${(v / 1_000_000).toFixed(0)}tr`}
            />
            <Tooltip content={<CustomTooltip />} />
            <Area
              type="monotone"
              dataKey="net"
              stroke="#2563eb"
              strokeWidth={2}
              fill="url(#colorNet)"
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
