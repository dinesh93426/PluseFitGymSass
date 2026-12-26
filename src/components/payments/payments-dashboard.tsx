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
import { Invoice, PaymentTransaction, RefundRecord } from "@/types/gym";
import { formatDate, formatINR } from "@/lib/format";
import { cn } from "@/lib/utils";

type PeriodFilter = "daily" | "weekly" | "monthly" | "yearly";

const METHOD_COLORS = ["#075B55", "#202C2B", "#27845C", "#6D9FC4", "#D4A72C"];

function settledAmount(payment: PaymentTransaction) {
  return payment.status === "Paid" || payment.status === "Partially Paid"
    ? payment.amountPaid ?? payment.amount
    : 0;
}

function startOfWeek(date: Date) {
  const start = new Date(date);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  start.setHours(0, 0, 0, 0);
  return start;
}

export function PaymentsDashboardView({
  payments,
  invoices = [],
  refunds,
  billingSummary,
  onOpenDues,
}: {
  payments: PaymentTransaction[];
  invoices?: Invoice[];
  refunds: RefundRecord[];
  billingSummary?: Record<string, unknown> | null;
  onOpenDues: () => void;
}) {
  const [period, setPeriod] = useState<PeriodFilter>("monthly");

  const paidSum = payments
    .reduce((sum, payment) => sum + settledAmount(payment), 0);
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const nextMonthStart = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const collectedThisMonth = payments
    .filter((payment) => {
      const date = new Date(payment.date);
      return date >= monthStart && date < nextMonthStart;
    })
    .reduce((sum, payment) => sum + settledAmount(payment), 0);
  const openInvoices = invoices.filter((inv) => {
    if (inv.status === "Paid") return false;
    const due = inv.balanceDue ?? Math.max(0, inv.total - (inv.amountPaid ?? 0));
    return due > 0;
  });
  const openInvoiceMemberIds = new Set(openInvoices.map((inv) => inv.memberId));
  const storeOverdueInvoiceSum = openInvoices
    .filter((inv) => {
      const dueDate = new Date(inv.dueDate);
      return inv.status === "Overdue" || (!Number.isNaN(dueDate.getTime()) && dueDate < now);
    })
    .reduce((s, inv) => s + (inv.balanceDue ?? Math.max(0, inv.total - (inv.amountPaid ?? 0))), 0);
  const storePendingInvoiceSum = openInvoices
    .filter((inv) => {
      const dueDate = new Date(inv.dueDate);
      return !(inv.status === "Overdue" || (!Number.isNaN(dueDate.getTime()) && dueDate < now));
    })
    .reduce((s, inv) => s + (inv.balanceDue ?? Math.max(0, inv.total - (inv.amountPaid ?? 0))), 0);
  const storePendingPaymentSum = payments
    .filter(
      (p) =>
        (p.status === "Pending" || p.status === "Partially Paid") &&
        !openInvoiceMemberIds.has(p.memberId)
    )
    .reduce((s, p) => s + Math.max(0, p.amount - (p.amountPaid ?? 0)), 0);
  const storeOverduePaymentSum = payments
    .filter((p) => p.status === "Overdue" && !openInvoiceMemberIds.has(p.memberId))
    .reduce((s, p) => s + Math.max(0, p.amount - (p.amountPaid ?? 0)), 0);

  const hasLiveBilling = billingSummary && typeof billingSummary.outstandingDuesInr === "number";
  const overdueSum = hasLiveBilling
    ? Math.max(0, Number(billingSummary.overduePaymentsInr ?? 0))
    : storeOverdueInvoiceSum + storeOverduePaymentSum;
  const totalOutstanding = hasLiveBilling
    ? Math.max(0, Number(billingSummary.outstandingDuesInr ?? 0))
    : storePendingInvoiceSum + storePendingPaymentSum + overdueSum;
  const pendingSum = Math.max(0, totalOutstanding - overdueSum);
  const totalRefunds = refunds.reduce((s, r) => s + r.refundAmount, 0);

  const totalBilled = paidSum + pendingSum + overdueSum || 1;
  const collectionRate = Math.round((paidSum / totalBilled) * 100);

  const revenueSeries = useMemo(() => {
    const bucketCount = period === "daily" ? 14 : period === "weekly" ? 12 : period === "monthly" ? 12 : 5;
    const buckets = Array.from({ length: bucketCount }, (_, index) => {
      const offset = bucketCount - index - 1;
      if (period === "daily") {
        const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset);
        const end = new Date(start);
        end.setDate(end.getDate() + 1);
        return { label: start.toLocaleDateString("en-IN", { day: "numeric", month: "short" }), start, end, revenue: 0 };
      }
      if (period === "weekly") {
        const start = startOfWeek(now);
        start.setDate(start.getDate() - offset * 7);
        const end = new Date(start);
        end.setDate(end.getDate() + 7);
        return { label: start.toLocaleDateString("en-IN", { day: "numeric", month: "short" }), start, end, revenue: 0 };
      }
      if (period === "monthly") {
        const start = new Date(now.getFullYear(), now.getMonth() - offset, 1);
        const end = new Date(start.getFullYear(), start.getMonth() + 1, 1);
        return { label: start.toLocaleDateString("en-IN", { month: "short", year: "2-digit" }), start, end, revenue: 0 };
      }
      const year = now.getFullYear() - offset;
      return { label: String(year), start: new Date(year, 0, 1), end: new Date(year + 1, 0, 1), revenue: 0 };
    });

    for (const payment of payments) {
      const amount = settledAmount(payment);
      if (!amount) continue;
      const paymentDate = new Date(payment.date);
      const bucket = buckets.find(({ start, end }) => paymentDate >= start && paymentDate < end);
      if (bucket) bucket.revenue += amount;
    }

    return buckets.map(({ label, revenue }) => ({ label, revenue }));
  }, [now, payments, period]);

  const monthlyComparison = useMemo(() => {
    const currentYear = now.getFullYear();
    return Array.from({ length: 12 }, (_, month) => {
      const currentStart = new Date(currentYear, month, 1);
      const currentEnd = new Date(currentYear, month + 1, 1);
      const previousStart = new Date(currentYear - 1, month, 1);
      const previousEnd = new Date(currentYear - 1, month + 1, 1);
      const totalForRange = (start: Date, end: Date) =>
        payments.reduce((sum, payment) => {
          const date = new Date(payment.date);
          return date >= start && date < end ? sum + settledAmount(payment) : sum;
        }, 0);
      return {
        month: currentStart.toLocaleDateString("en-IN", { month: "short" }),
        current: totalForRange(currentStart, currentEnd),
        previous: totalForRange(previousStart, previousEnd),
      };
    });
  }, [now, payments]);

  const methodDist = useMemo(() => {
    const map: Record<string, number> = {};
    payments
      .forEach((p) => {
        map[p.method] = (map[p.method] ?? 0) + settledAmount(p);
      });
    return Object.entries(map).map(([name, value]) => ({ name, value }));
  }, [payments]);

  const statusBreakdown = [
    { label: "Paid", amount: paidSum, color: "bg-[#27845C]", pct: Math.round((paidSum / totalBilled) * 100) },
    { label: "Pending", amount: pendingSum, color: "bg-[#D4A72C]", pct: Math.round((pendingSum / totalBilled) * 100) },
    { label: "Overdue", amount: overdueSum, color: "bg-[#D96C6C]", pct: Math.round((overdueSum / totalBilled) * 100) },
  ];

  const upcomingDues = [
    ...openInvoices.map((inv) => ({
      id: inv.id,
      memberName: inv.memberName,
      planName: `${inv.invoiceNo} · ${inv.planName}`,
      dueDate: inv.dueDate || inv.issueDate,
      remaining: inv.balanceDue ?? Math.max(0, inv.total - (inv.amountPaid ?? 0)),
      status: inv.status,
    })),
    ...payments
      .filter(
        (p) =>
          (p.status === "Pending" || p.status === "Overdue" || p.status === "Partially Paid") &&
          !openInvoiceMemberIds.has(p.memberId)
      )
      .map((p) => ({
        id: p.id,
        memberName: p.memberName,
        planName: p.planName,
        dueDate: p.dueDate ?? p.date,
        remaining: Math.max(0, p.amount - (p.amountPaid ?? 0)),
        status: p.status,
      })),
  ];

  return (
    <div className="space-y-6">
      {/* 6 KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <KpiCard title="Total Revenue" value={formatINR(paidSum, true)} subtitle="settled payments" icon={IndianRupee} accent compactValue />
        <KpiCard title="Collected This Month" value={formatINR(collectedThisMonth, true)} delta="month to date" icon={CheckCircle2} accent compactValue />
        <KpiCard title="Pending Payments" value={formatINR(pendingSum, true)} delta="Upcoming" deltaType="neutral" icon={Clock} compactValue />
        <KpiCard title="Overdue Payments" value={formatINR(overdueSum, true)} delta="Action needed" deltaType="down" icon={AlertCircle} compactValue />
        <KpiCard title="Total Refunds" value={formatINR(totalRefunds, true)} delta={`${refunds.length} records`} deltaType="neutral" icon={RotateCcw} compactValue />
        <KpiCard title="Collection Rate" value={`${collectionRate}%`} delta="of billed" icon={Percent} compactValue />
      </div>

      {/* Revenue Overview + Payment Method Distribution */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <ChartCard
          title="Revenue Overview & Period Comparison"
          description="Settled collections from recorded gym-member payments (INR)"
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
          {revenueSeries.some((item) => item.revenue > 0) ? <div className="h-64">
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
              </AreaChart>
            </ResponsiveContainer>
          </div> : <p className="flex h-64 items-center justify-center text-sm text-[#84918D]">No settled payment data for this period.</p>}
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
          {monthlyComparison.some((item) => item.current > 0 || item.previous > 0) ? <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyComparison}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EEF2EA" />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={(v) => `₹${(v / 100000).toFixed(0)}L`} tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} width={48} />
                <Tooltip formatter={(v) => [formatINR(Number(v ?? 0)), ""]} />
                <Bar dataKey="current" name={String(now.getFullYear())} fill="#075B55" radius={[4, 4, 0, 0]} />
                <Bar dataKey="previous" name={String(now.getFullYear() - 1)} fill="#E4EAE5" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div> : <p className="flex h-56 items-center justify-center text-sm text-[#84918D]">No settled payment data for these years.</p>}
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
              upcomingDues.slice(0, 5).map((d) => (
                  <div key={d.id} className="flex items-center justify-between py-3 text-xs">
                    <div>
                      <p className="font-semibold text-[#202C2B]">{d.memberName}</p>
                      <p className="text-[#84918D]">
                        {d.planName} · Due {formatDate(d.dueDate)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-bold text-[#D96C6C] tabular-nums">{formatINR(d.remaining)}</p>
                      <StatusBadge status={d.status} />
                    </div>
                  </div>
                ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
