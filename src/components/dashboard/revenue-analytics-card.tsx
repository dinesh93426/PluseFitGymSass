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
    const scoped = filterByScope(payments).filter((p) => p.status === "Paid");
    const buckets = new Map<string, { revenue: number; membership: number; pt: number; other: number }>();

    for (const p of scoped) {
      const dateStr = p.date || new Date().toISOString().slice(0, 10);
      const key =
        granularity === "daily"
          ? dateStr.slice(5)
          : granularity === "weekly"
            ? `W${Math.ceil(Number(dateStr.slice(8, 10)) / 7)} ${dateStr.slice(5, 7)}`
            : dateStr.slice(0, 7);

      const entry = buckets.get(key) ?? { revenue: 0, membership: 0, pt: 0, other: 0 };
      const amt = Math.round(p.amount * branchScale);
      entry.revenue += amt;
      if (p.planName.toLowerCase().includes("pt") || p.planName.toLowerCase().includes("trainer")) {
        entry.pt += amt;
      } else if (p.planName.toLowerCase().includes("other")) {
        entry.other += amt;
      } else {
        entry.membership += amt;
      }
      buckets.set(key, entry);
    }

    if (buckets.size === 0) {
      return [{ name: "Current", revenue: 0, prevPeriod: 0, membership: 0, pt: 0, other: 0 }];
    }

    const entries = Array.from(buckets.entries()).sort((a, b) => a[0].localeCompare(b[0]));
    return entries.map(([name, val], idx) => ({
      name,
      revenue: val.revenue,
      prevPeriod: idx > 0 ? entries[idx - 1]![1].revenue : 0,
      membership: val.membership,
      pt: val.pt,
      other: val.other,
    }));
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
                tickFormatter={(v) => (v >= 100000 ? `₹${(v / 100000).toFixed(1)}L` : `₹${(v / 1000).toFixed(0)}K`)}
                tick={{ fontSize: 11, fill: "#64748B" }}
                axisLine={false}
                tickLine={false}
                width={52}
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
                tickFormatter={(v) => (v >= 100000 ? `₹${(v / 100000).toFixed(1)}L` : `₹${(v / 1000).toFixed(0)}K`)}
                tick={{ fontSize: 11, fill: "#64748B" }}
                axisLine={false}
                tickLine={false}
                width={52}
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
