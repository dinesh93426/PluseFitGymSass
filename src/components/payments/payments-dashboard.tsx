"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  IndianRupee,
  Percent,
  RotateCcw,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { KpiCard } from "@/components/shared/kpi-card";
import { ChartCard } from "@/components/shared/chart-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PaymentTransaction, RefundRecord } from "@/types/gym";
import {
  REVENUE_DAILY_DATA,
  REVENUE_TREND_DATA,
  REVENUE_WEEKLY_DATA,
} from "@/data/engagement-fitness-ai";
import { formatDate, formatINR } from "@/lib/format";
import { cn } from "@/lib/utils";

type PeriodFilter = "daily" | "weekly" | "monthly" | "yearly";

const YEARLY_DATA = [
  { label: "FY 23-24", revenue: 18400000, prevPeriod: 15200000 },
  { label: "FY 24-25", revenue: 22900000, prevPeriod: 18400000 },
  { label: "FY 25-26", revenue: 26800000, prevPeriod: 22900000 },
  { label: "FY 26-27 (Est.)", revenue: 30400000, prevPeriod: 26800000 },
];

const METHOD_COLORS = ["#075B55", "#202C2B", "#27845C", "#6D9FC4", "#D4A72C"];

export function PaymentsDashboardView({
  payments,
  refunds,
  onOpenDues,
}: {
  payments: PaymentTransaction[];
  refunds: RefundRecord[];
  onOpenDues: () => void;
}) {
  const [period, setPeriod] = useState<PeriodFilter>("monthly");

  const paidSum = payments
    .filter((p) => p.status === "Paid" || p.status === "Partially Paid")
    .reduce((s, p) => s + (p.amountPaid ?? p.amount), 0);
  const collectedThisMonth = payments
    .filter((p) => p.date.startsWith("2026-12") && (p.status === "Paid" || p.status === "Partially Paid"))
    .reduce((s, p) => s + (p.amountPaid ?? p.amount), 0);
  const pendingSum = payments
    .filter((p) => p.status === "Pending" || p.status === "Partially Paid")
    .reduce((s, p) => s + Math.max(0, p.amount - (p.amountPaid ?? 0)), 0);
  const overdueSum = payments
    .filter((p) => p.status === "Overdue")
    .reduce((s, p) => s + Math.max(0, p.amount - (p.amountPaid ?? 0)), 0);
  const totalRefunds = refunds.reduce((s, r) => s + r.refundAmount, 0);

  const totalBilled = paidSum + pendingSum + overdueSum || 1;
  const collectionRate = Math.round((paidSum / totalBilled) * 100);

  const revenueSeries = useMemo(() => {
    if (period === "daily") return REVENUE_DAILY_DATA.map((d) => ({ label: d.label, revenue: d.revenue, prev: d.prevPeriod }));
    if (period === "weekly") return REVENUE_WEEKLY_DATA.map((d) => ({ label: d.label, revenue: d.revenue, prev: d.prevPeriod }));
    if (period === "yearly") return YEARLY_DATA.map((d) => ({ label: d.label, revenue: d.revenue, prev: d.prevPeriod }));
    return REVENUE_TREND_DATA.map((d) => ({ label: d.month, revenue: d.revenue, prev: d.prevPeriod }));
  }, [period]);

  const methodDist = useMemo(() => {
    const map: Record<string, number> = {};
    payments
      .filter((p) => p.status === "Paid" || p.status === "Partially Paid")
      .forEach((p) => {
        map[p.method] = (map[p.method] ?? 0) + (p.amountPaid ?? p.amount);
      });
    return Object.entries(map).map(([name, value]) => ({ name, value }));
  }, [payments]);

  const statusBreakdown = [
    { label: "Paid", amount: paidSum, color: "bg-[#27845C]", pct: Math.round((paidSum / totalBilled) * 100) },
    { label: "Pending", amount: pendingSum, color: "bg-[#D4A72C]", pct: Math.round((pendingSum / totalBilled) * 100) },
    { label: "Overdue", amount: overdueSum, color: "bg-[#D96C6C]", pct: Math.round((overdueSum / totalBilled) * 100) },
  ];

  const upcomingDues = payments.filter(
    (p) => p.status === "Pending" || p.status === "Overdue" || p.status === "Partially Paid"
  );

  return (
    <div className="space-y-6">
      {/* 6 KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <KpiCard title="Total Revenue" value={formatINR(paidSum + 2430000, true)} delta="+12.4%" subtitle="cumulative" icon={IndianRupee} accent />
        <KpiCard title="Collected This Month" value={formatINR(collectedThisMonth)} delta="Dec MTD" icon={CheckCircle2} accent />
        <KpiCard title="Pending Payments" value={formatINR(pendingSum)} delta="Upcoming" deltaType="neutral" icon={Clock} />
        <KpiCard title="Overdue Payments" value={formatINR(overdueSum)} delta="Action needed" deltaType="down" icon={AlertCircle} />
        <KpiCard title="Total Refunds (Sim)" value={formatINR(totalRefunds)} delta={`${refunds.length} record`} deltaType="neutral" icon={RotateCcw} />
        <KpiCard title="Collection Rate" value={`${collectionRate}%`} delta="of billed" icon={Percent} />
      </div>

      {/* Revenue Overview + Payment Method Distribution */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <ChartCard
          title="Revenue Overview & Period Comparison"
          description="Gross collections vs previous period benchmark (INR)"
          className="lg:col-span-7"
          rightSlot={
            <div className="inline-flex rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-0.5 text-[11px] font-medium">
              {(["daily", "weekly", "monthly", "yearly"] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPeriod(p)}
                  className={cn(
                    "rounded-md px-2.5 py-1 capitalize transition-colors cursor-pointer",
                    period === p ? "bg-white text-[#202C2B] shadow-xs" : "text-[#84918D] hover:text-[#202C2B]"
                  )}
                >
                  {p}
                </button>
              ))}
            </div>
          }
        >
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={revenueSeries} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="payRevFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#075B55" stopOpacity={0.16} />
                    <stop offset="95%" stopColor="#075B55" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EEF2EA" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} />
                <YAxis
                  tickFormatter={(v) => formatINR(v, true)}
                  tick={{ fontSize: 11, fill: "#84918D" }}
                  axisLine={false}
                  tickLine={false}
                  width={54}
                />
                <Tooltip formatter={(v) => [formatINR(Number(v ?? 0)), ""]} />
                <Area type="monotone" dataKey="revenue" name="Current" stroke="#075B55" strokeWidth={2} fill="url(#payRevFill)" />
                <Area type="monotone" dataKey="prev" name="Previous" stroke="#A3ADA8" strokeDasharray="4 4" strokeWidth={1.5} fill="transparent" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        <ChartCard
          title="Payment Method Distribution"
          description="Share of settled collections by channel"
          className="lg:col-span-5"
        >
          <div className="grid grid-cols-1 items-center gap-3 sm:grid-cols-12">
            <div className="h-52 sm:col-span-6">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={methodDist} dataKey="value" nameKey="name" innerRadius={44} outerRadius={72} paddingAngle={3}>
                    {methodDist.map((_, idx) => (
                      <Cell key={idx} fill={METHOD_COLORS[idx % METHOD_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(v) => [formatINR(Number(v ?? 0)), ""]} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="space-y-2 sm:col-span-6">
              {methodDist.map((item, idx) => (
                <div key={item.name} className="flex items-center gap-2 text-xs">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: METHOD_COLORS[idx % METHOD_COLORS.length] }}
                  />
                  <span className="truncate text-[#84918D]">{item.name}</span>
                  <span className="ml-auto font-semibold tabular-nums">{formatINR(item.value, true)}</span>
                </div>
              ))}
            </div>
          </div>
        </ChartCard>
      </div>

      {/* Paid vs Pending vs Overdue + Monthly Comparison */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Paid vs Pending vs Overdue Breakdown</CardTitle>
            <CardDescription>Live receivable health across all billed invoices</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex h-3 w-full overflow-hidden rounded-full bg-[#EEF2EA]">
              {statusBreakdown.map((s) => (
                <div key={s.label} className={s.color} style={{ width: `${Math.max(2, s.pct)}%` }} />
              ))}
            </div>
            <div className="space-y-2.5 text-xs">
              {statusBreakdown.map((s) => (
                <div key={s.label} className="flex items-center justify-between rounded-lg border border-[#E4EAE5] p-2.5">
                  <div className="flex items-center gap-2">
                    <span className={`h-2.5 w-2.5 rounded-full ${s.color}`} />
                    <span className="font-medium text-[#202C2B]">{s.label}</span>
                  </div>
                  <div className="text-right tabular-nums">
                    <span className="font-semibold text-[#202C2B]">{formatINR(s.amount)}</span>
                    <span className="ml-2 text-[#84918D]">({s.pct}%)</span>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <ChartCard
          title="Monthly Revenue Comparison"
          description="Current year vs previous year monthly collections"
          className="lg:col-span-7"
        >
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={REVENUE_TREND_DATA}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EEF2EA" />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={(v) => `₹${(v / 100000).toFixed(0)}L`} tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} width={48} />
                <Tooltip formatter={(v) => [formatINR(Number(v ?? 0)), ""]} />
                <Bar dataKey="revenue" name="2026" fill="#075B55" radius={[4, 4, 0, 0]} />
                <Bar dataKey="prevPeriod" name="2025" fill="#E4EAE5" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
      </div>

      {/* Recent Transactions + Upcoming Dues */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Recent Transactions</CardTitle>
              <CardDescription>Click any transaction for detailed breakdown</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="divide-y divide-[#EEF2EA] pt-0">
            {payments.slice(0, 5).map((p) => (
              <Link
                key={p.id}
                href={`/payments/${p.id}`}
                className="flex items-center justify-between py-3 hover:bg-[#EEF2EA] rounded-lg px-2 -mx-2 transition-colors"
              >
                <div>
                  <p className="text-xs font-semibold text-[#202C2B]">{p.memberName}</p>
                  <p className="font-mono text-[11px] text-[#84918D]">
                    {p.receiptNo} · {p.method} · {formatDate(p.date)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs font-bold tabular-nums">{formatINR(p.amount)}</p>
                  <StatusBadge status={p.status} />
                </div>
              </Link>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Upcoming &amp; Overdue Payment Dues</CardTitle>
              <CardDescription>Members with pending or partial balances</CardDescription>
            </div>
            <button
              type="button"
              onClick={onOpenDues}
              className="inline-flex items-center gap-0.5 text-xs font-medium text-[#075B55] hover:underline cursor-pointer"
            >
              Manage Dues <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </CardHeader>
          <CardContent className="divide-y divide-[#EEF2EA] pt-0">
            {upcomingDues.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#84918D]">All member dues are cleared.</p>
            ) : (
              upcomingDues.slice(0, 5).map((d) => {
                const rem = Math.max(0, d.amount - (d.amountPaid ?? 0));
                return (
                  <div key={d.id} className="flex items-center justify-between py-3 text-xs">
                    <div>
                      <p className="font-semibold text-[#202C2B]">{d.memberName}</p>
                      <p className="text-[#84918D]">
                        {d.planName} · Due {formatDate(d.dueDate ?? d.date)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-bold text-[#D96C6C] tabular-nums">{formatINR(rem)}</p>
                      <StatusBadge status={d.status} />
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
