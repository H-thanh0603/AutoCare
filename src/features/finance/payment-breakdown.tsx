"use client";

import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from "recharts";
import { formatVnd } from "@/lib/money";
import type { PaymentMethodBreakdown } from "./reports-service";

interface Props {
  methods: PaymentMethodBreakdown[];
}

const COLORS: Record<string, string> = {
  CASH: "#22c55e",
  BANK_TRANSFER: "#2563eb",
  CARD: "#a855f7",
  OTHER: "#94a3b8",
};

function CustomTooltip({ active, payload }: { active?: boolean; payload?: Array<{ payload: PaymentMethodBreakdown }> }) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return (
    <div className="rounded-lg border bg-white p-3 shadow-lg dark:bg-slate-950">
      <p className="text-sm font-semibold">{d.label}</p>
      <p className="text-muted-foreground text-xs">
        {formatVnd(d.total)} ({d.percentage}%)
      </p>
    </div>
  );
}

export function PaymentBreakdown({ methods }: Props) {
  if (methods.length === 0) {
    return (
      <div className="rounded-xl border bg-white p-6 shadow-sm dark:bg-slate-950">
        <h3 className="mb-2 text-sm font-semibold">Phân bổ thanh toán</h3>
        <p className="text-muted-foreground text-sm italic">Chưa có dữ liệu.</p>
      </div>
    );
  }

  return (
    <div className="rounded-xl border bg-white p-6 shadow-sm dark:bg-slate-950">
      <h3 className="mb-4 text-sm font-semibold">Phân bổ thanh toán</h3>
      <div className="h-52">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={methods}
              dataKey="total"
              nameKey="label"
              cx="50%"
              cy="50%"
              innerRadius={50}
              outerRadius={80}
              paddingAngle={2}
            >
              {methods.map((m) => (
                <Cell
                  key={m.method}
                  fill={COLORS[m.method] ?? "#94a3b8"}
                />
              ))}
            </Pie>
            <Tooltip content={<CustomTooltip />} />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-4 space-y-2">
        {methods.map((m) => (
          <div key={m.method} className="flex items-center justify-between text-sm">
            <div className="flex items-center gap-2">
              <span
                className="inline-block size-3 rounded-full"
                style={{ backgroundColor: COLORS[m.method] ?? "#94a3b8" }}
              />
              <span>{m.label}</span>
            </div>
            <div className="text-right">
              <span className="font-medium">{formatVnd(m.total)}</span>
              <span className="text-muted-foreground ml-2 text-xs">{m.percentage}%</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
