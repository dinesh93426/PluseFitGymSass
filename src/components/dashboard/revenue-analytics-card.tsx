"use client";

import React, { useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ChartCard } from "@/components/shared/chart-card";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { formatINR } from "@/lib/format";
import { cn } from "@/lib/utils";

type Granularity = "daily" | "weekly" | "monthly";
type ViewMode = "comparison" | "breakdown";

export function RevenueAnalyticsCard({ branchScale = 1 }: { branchScale?: number }) {
  const [granularity, setGranularity] = useState<Granularity>("monthly");
  const [viewMode, setViewMode] = useState<ViewMode>("comparison");
  const payments = useGymStore((s) => s.payments);
  const { filterByScope } = useTenantContext();

  const chartData = useMemo(() => {
    const scoped = filterByScope(payments).filter(
      (p) => p.status === "Paid" || p.status === "Partially Paid"
    );
    const now = new Date();
    const bucketDefs: { key: string; label: string; prevKey: string }[] = [];

    if (granularity === "daily") {
      for (let i = 6; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
        const prev = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i - 7);
        const fmtKey = (dt: Date) =>
          `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
        bucketDefs.push({
          key: fmtKey(d),
          prevKey: fmtKey(prev),
          label: d.toLocaleDateString("en-IN", { day: "numeric", month: "short" }),
        });
      }
    } else if (granularity === "weekly") {
      const startOfWeek = (dt: Date) => {
        const copy = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate());
        copy.setDate(copy.getDate() - ((copy.getDay() + 6) % 7));
        return copy;
      };
      const currWeek = startOfWeek(now);
      for (let i = 5; i >= 0; i--) {
        const d = new Date(currWeek);
        d.setDate(d.getDate() - i * 7);
        const prev = new Date(d);
        prev.setDate(prev.getDate() - 42);
        const fmtKey = (dt: Date) =>
          `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
        bucketDefs.push({
          key: fmtKey(d),
          prevKey: fmtKey(prev),
          label: d.toLocaleDateString("en-IN", { day: "numeric", month: "short" }),
        });
      }
    } else {
      for (let i = 5; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const prev = new Date(d.getFullYear(), d.getMonth() - 1, 1);
        const fmtKey = (dt: Date) =>
          `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
        bucketDefs.push({
          key: fmtKey(d),
          prevKey: fmtKey(prev),
          label: d.toLocaleDateString("en-IN", { month: "short", year: "2-digit" }),
        });
      }
    }

    const sums = new Map<string, { revenue: number; membership: number; pt: number; other: number }>();
    for (const p of scoped) {
      const dateStr = (p.date || "").slice(0, 10);
      if (!dateStr) continue;
      let bucketKey = dateStr.slice(0, 7);
      if (granularity === "daily") {
        bucketKey = dateStr;
      } else if (granularity === "weekly") {
        const [y, m, day] = dateStr.split("-").map(Number);
        const dt = new Date(y, m - 1, day);
        dt.setDate(dt.getDate() - ((dt.getDay() + 6) % 7));
        bucketKey = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
      }
      const entry = sums.get(bucketKey) ?? { revenue: 0, membership: 0, pt: 0, other: 0 };
      const amt = Math.round((p.amountPaid ?? p.amount) * branchScale);
      entry.revenue += amt;
      if (p.planName.toLowerCase().includes("pt") || p.planName.toLowerCase().includes("trainer")) {
        entry.pt += amt;
      } else if (p.planName.toLowerCase().includes("other")) {
        entry.other += amt;
      } else {
        entry.membership += amt;
      }
      sums.set(bucketKey, entry);
    }

    return bucketDefs.map((b) => {
      const cur = sums.get(b.key) ?? { revenue: 0, membership: 0, pt: 0, other: 0 };
      const prev = sums.get(b.prevKey) ?? { revenue: 0, membership: 0, pt: 0, other: 0 };
      return {
        name: b.label,
        revenue: cur.revenue,
        prevPeriod: prev.revenue,
        membership: cur.membership,
        pt: cur.pt,
        other: cur.other,
      };
    });
  }, [payments, filterByScope, granularity, branchScale]);

  const totals = useMemo(() => {
    return chartData.reduce(
      (acc, r) => ({
        revenue: acc.revenue + r.revenue,
        prev: acc.prev + r.prevPeriod,
        membership: acc.membership + r.membership,
        pt: acc.pt + r.pt,
        other: acc.other + r.other,
      }),
      { revenue: 0, prev: 0, membership: 0, pt: 0, other: 0 }
    );
  }, [chartData]);

  const growthPct = totals.prev > 0 ? (((totals.revenue - totals.prev) / totals.prev) * 100).toFixed(1) : "0.0";

  return (
    <ChartCard
      title="Revenue Analytics"
      description="Membership, personal training & other income vs previous period (INR)"
      className="dashboard-revenue-card xl:col-span-8"
      rightSlot={
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-[#E4EAE5] bg-[#EEF2EA] p-0.5 text-[11px] font-medium">
            {(["daily", "weekly", "monthly"] as const).map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setGranularity(g)}
                className={cn(
                  "rounded-lg px-2.5 py-1 capitalize transition-colors cursor-pointer",
                  granularity === g ? "bg-white text-[#075B55] font-semibold shadow-xs" : "text-[#84918D] hover:text-[#202C2B]"
                )}
              >
                {g}
              </button>
            ))}
          </div>
          <div className="inline-flex rounded-xl border border-[#E4EAE5] bg-[#EEF2EA] p-0.5 text-[11px] font-medium">
            <button
              type="button"
              onClick={() => setViewMode("comparison")}
              className={cn(
                "rounded-lg px-2.5 py-1 transition-colors cursor-pointer",
                viewMode === "comparison"
                  ? "bg-white text-[#075B55] font-semibold shadow-xs"
                  : "text-[#84918D] hover:text-[#202C2B]"
              )}
            >
              vs Prior
            </button>
            <button
              type="button"
              onClick={() => setViewMode("breakdown")}
              className={cn(
                "rounded-lg px-2.5 py-1 transition-colors cursor-pointer",
                viewMode === "breakdown"
                  ? "bg-white text-[#075B55] font-semibold shadow-xs"
                  : "text-[#84918D] hover:text-[#202C2B]"
              )}
            >
              By Stream
            </button>
          </div>
        </div>
      }
    >
      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          {viewMode === "comparison" ? (
            <AreaChart data={chartData} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="revCurrentFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#10B981" stopOpacity={0.2} />
                  <stop offset="95%" stopColor="#10B981" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="4 4" vertical={false} stroke="#E5EAEA" />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#64748B" }} axisLine={false} tickLine={false} />
              <YAxis
                tickFormatter={(v) => formatINR(Number(v))}
                tick={{ fontSize: 11, fill: "#64748B" }}
                axisLine={false}
                tickLine={false}
                width={66}
              />
              <Tooltip
                formatter={(value) => [formatINR(Number(value ?? 0)), ""]}
                contentStyle={{ borderRadius: "12px", border: "1px solid #E5EAEA", fontSize: "12px", color: "#0F172A" }}
              />
              <Area
                type="monotone"
                dataKey="revenue"
                name="Current Period"
                stroke="#10B981"
                strokeWidth={2.2}
                fill="url(#revCurrentFill)"
                dot={{ r: 3, fill: "#10B981", stroke: "#FFFFFF", strokeWidth: 2 }}
              />
              <Line
                type="monotone"
                dataKey="prevPeriod"
                name="Previous Period"
                stroke="#22D3EE"
                strokeDasharray="4 4"
                strokeWidth={2}
                dot={false}
              />
            </AreaChart>
          ) : (
            <BarChart data={chartData} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="4 4" vertical={false} stroke="#E5EAEA" />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#64748B" }} axisLine={false} tickLine={false} />
              <YAxis
                tickFormatter={(v) => formatINR(Number(v))}
                tick={{ fontSize: 11, fill: "#64748B" }}
                axisLine={false}
                tickLine={false}
                width={66}
              />
              <Tooltip
                formatter={(value) => [formatINR(Number(value ?? 0)), ""]}
                contentStyle={{ borderRadius: "12px", border: "1px solid #E5EAEA", fontSize: "12px", color: "#0F172A" }}
              />
              <Bar dataKey="membership" name="Membership" stackId="a" fill="#10B981" />
              <Bar dataKey="pt" name="Personal Training" stackId="a" fill="#22D3EE" />
              <Bar dataKey="other" name="Other Income" stackId="a" fill="#F59E0B" radius={[6, 6, 0, 0]} />
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>

      <div className="dashboard-revenue-summary mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border border-[#DCECE5] bg-[#E8F3EF]/70 px-3 py-2">
          <p className="text-[10px] font-medium uppercase tracking-wider text-[#84918D]">Period Total</p>
          <p className="mt-0.5 text-sm font-bold text-[#202C2B] tabular-nums">
            {formatINR(totals.revenue, true)}
          </p>
          <p className="text-[10px] font-medium text-[#27845C] tabular-nums">+{growthPct}% vs prior</p>
        </div>
        <div className="rounded-xl border border-[#E4EAE5] bg-white px-3 py-2">
          <p className="text-[10px] font-medium uppercase tracking-wider text-[#84918D]">Memberships</p>
          <p className="mt-0.5 text-sm font-semibold text-[#202C2B] tabular-nums">
            {formatINR(totals.membership, true)}
          </p>
          <p className="text-[10px] text-[#84918D]">74% share</p>
        </div>
        <div className="rounded-xl border border-[#E4EAE5] bg-white px-3 py-2">
          <p className="text-[10px] font-medium uppercase tracking-wider text-[#84918D]">Personal Training</p>
          <p className="mt-0.5 text-sm font-semibold text-[#075B55] tabular-nums">
            {formatINR(totals.pt, true)}
          </p>
          <p className="text-[10px] text-[#84918D]">19% share</p>
        </div>
        <div className="rounded-xl border border-[#E4EAE5] bg-white px-3 py-2">
          <p className="text-[10px] font-medium uppercase tracking-wider text-[#84918D]">Other Income</p>
          <p className="mt-0.5 text-sm font-semibold text-[#202C2B] tabular-nums">
            {formatINR(totals.other, true)}
          </p>
          <p className="text-[10px] text-[#84918D]">Cafe &amp; day pass</p>
        </div>
      </div>
    </ChartCard>
  );
}
