"use client";

import React, { useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Activity,
  ArrowUpRight,
  Download,
  IndianRupee,
  Target,
  TrendingUp,
  UserCheck,
  Users,
  Wallet,
} from "lucide-react";
import { useTenantContext } from "@/hooks/useFilteredData";
import { useGymStore } from "@/store/useGymStore";
import { KpiCard } from "@/components/shared/kpi-card";
import { ChartCard } from "@/components/shared/chart-card";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { SelectField } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatINR } from "@/lib/format";
import { exportRowsToCsv } from "@/components/marketing/marketing-helpers";
import { toast } from "sonner";

const COLORS = ["#075B55", "#202C2B", "#27845C", "#6D9FC4", "#D4A72C", "#0B7168"];

type RevenueGranularity = "daily" | "weekly" | "monthly" | "yearly";

function moveRevenuePeriod(date: Date, amount: number, granularity: RevenueGranularity) {
  const moved = new Date(date);
  if (granularity === "daily") moved.setUTCDate(moved.getUTCDate() + amount);
  if (granularity === "weekly") moved.setUTCDate(moved.getUTCDate() + amount * 7);
  if (granularity === "monthly") moved.setUTCMonth(moved.getUTCMonth() + amount);
  if (granularity === "yearly") moved.setUTCFullYear(moved.getUTCFullYear() + amount);
  return moved;
}

function revenuePeriodStart(date: Date, granularity: RevenueGranularity) {
  const start = new Date(date);
  if (granularity === "daily") start.setUTCHours(0, 0, 0, 0);
  if (granularity === "weekly") {
    start.setUTCHours(0, 0, 0, 0);
    start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
  }
  if (granularity === "monthly") {
    start.setUTCDate(1);
    start.setUTCHours(0, 0, 0, 0);
  }
  if (granularity === "yearly") {
    start.setUTCMonth(0, 1);
    start.setUTCHours(0, 0, 0, 0);
  }
  return start;
}

function revenuePeriodKey(date: Date, granularity: RevenueGranularity) {
  const start = revenuePeriodStart(date, granularity);
  return granularity === "yearly"
    ? String(start.getUTCFullYear())
    : granularity === "monthly"
      ? `${start.getUTCFullYear()}-${String(start.getUTCMonth() + 1).padStart(2, "0")}`
      : start.toISOString().slice(0, 10);
}

function buildRevenueSeries(
  payments: ReturnType<typeof useGymStore.getState>["payments"],
  granularity: RevenueGranularity
) {
  const now = new Date();
  const currentAnchor = revenuePeriodStart(now, granularity);
  const bucketCount = granularity === "daily" ? 7 : granularity === "weekly" ? 4 : granularity === "monthly" ? 6 : 3;
  const currentPeriods = Array.from({ length: bucketCount }, (_, index) =>
    moveRevenuePeriod(currentAnchor, index - bucketCount + 1, granularity)
  );
  const previousPeriods = currentPeriods.map((period) => moveRevenuePeriod(period, -bucketCount, granularity));
  const currentKeys = new Map(currentPeriods.map((period, index) => [revenuePeriodKey(period, granularity), index]));
  const previousKeys = new Map(previousPeriods.map((period, index) => [revenuePeriodKey(period, granularity), index]));
  const current = Array(bucketCount).fill(0) as number[];
  const previous = Array(bucketCount).fill(0) as number[];
  const paidPayments = payments.filter((payment) => payment.status === "Paid" || payment.status === "Partially Paid");

  paidPayments.forEach((payment) => {
    const paidDate = new Date(`${payment.date}T00:00:00.000Z`);
    if (Number.isNaN(paidDate.getTime())) return;
    const key = revenuePeriodKey(paidDate, granularity);
    const currentIndex = currentKeys.get(key);
    const previousIndex = previousKeys.get(key);
    const amount = payment.amountPaid ?? payment.amount;
    if (currentIndex !== undefined) current[currentIndex] += amount;
    if (previousIndex !== undefined) previous[previousIndex] += amount;
  });

  return currentPeriods.map((period, index) => ({
    label:
      granularity === "daily"
        ? new Intl.DateTimeFormat("en", { weekday: "short", timeZone: "UTC" }).format(period)
        : granularity === "weekly"
          ? `Week ${index + 1}`
          : granularity === "monthly"
            ? new Intl.DateTimeFormat("en", { month: "short", timeZone: "UTC" }).format(period)
            : String(period.getUTCFullYear()),
    current: current[index],
    previous: previous[index],
  }));
}

function getCheckInHour(value: string) {
  const timestamp = new Date(value);
  if (value.includes("T") && !Number.isNaN(timestamp.getTime())) return timestamp.getHours();

  const match = value.match(/(\d{1,2}):\d{2}\s*(AM|PM)/i);
  if (!match) return null;
  const hour = Number(match[1]) % 12;
  return match[2].toUpperCase() === "PM" ? hour + 12 : hour;
}

export function AdvancedAnalyticsView() {
  const { activeGymId, gymBranches, activeBranchId } = useTenantContext();
  const [branchFilter, setBranchFilter] = useState<string>(activeBranchId);
  const [granularity, setGranularity] = useState<RevenueGranularity>("monthly");
  const [comparePrev, setComparePrev] = useState<boolean>(true);
  const [activeTab, setActiveTab] = useState<string>("revenue");

  const allMembers = useGymStore((s) => s.members);
  const allPayments = useGymStore((s) => s.payments);
  const allExpenses = useGymStore((s) => s.expenses);
  const allAttendance = useGymStore((s) => s.attendance);
  const allLeads = useGymStore((s) => s.leads);
  const allPlans = useGymStore((s) => s.plans);
  const allTrainers = useGymStore((s) => s.trainers);
  const allPayroll = useGymStore((s) => s.payroll);
  const allStaffAttendance = useGymStore((s) => s.staffAttendance);

  const scopeFilter = useMemo(
    () => (gymId: string, branchId: string) =>
      gymId === activeGymId && (branchFilter === "all" || branchId === branchFilter),
    [activeGymId, branchFilter]
  );

  const members = useMemo(
    () => allMembers.filter((m) => scopeFilter(m.gymId, m.branchId)),
    [allMembers, scopeFilter]
  );
  const payments = useMemo(
    () => allPayments.filter((p) => scopeFilter(p.gymId, p.branchId)),
    [allPayments, scopeFilter]
  );
  const expenses = useMemo(
    () => allExpenses.filter((e) => scopeFilter(e.gymId, e.branchId)),
    [allExpenses, scopeFilter]
  );
  const attendance = useMemo(
    () => allAttendance.filter((a) => scopeFilter(a.gymId, a.branchId)),
    [allAttendance, scopeFilter]
  );
  const leads = useMemo(
    () => allLeads.filter((l) => scopeFilter(l.gymId, l.branchId)),
    [allLeads, scopeFilter]
  );
  const plans = useMemo(() => allPlans.filter((p) => p.gymId === activeGymId), [allPlans, activeGymId]);
  const trainers = useMemo(
    () => allTrainers.filter((t) => scopeFilter(t.gymId, t.branchId)),
    [allTrainers, scopeFilter]
  );
  const payroll = useMemo(
    () => allPayroll.filter((p) => p.gymId === activeGymId),
    [allPayroll, activeGymId]
  );
  const staffAttendance = useMemo(
    () => allStaffAttendance.filter((s) => scopeFilter(s.gymId, s.branchId)),
    [allStaffAttendance, scopeFilter]
  );

  const kpis = useMemo(() => {
    const paidPayments = payments.filter((p) => p.status === "Paid" || p.status === "Partially Paid");
    const totalRevenue = paidPayments.reduce((sum, p) => sum + (p.amountPaid ?? p.amount), 0);
    const totalExpenses = expenses.reduce((sum, e) => sum + e.amount, 0);
    const netProfit = totalRevenue - totalExpenses;
    const activeMembersCount = members.filter((m) => m.status === "Active" || m.status === "Expiring Soon").length;
    const expiredCount = members.filter((m) => m.status === "Expired").length;
    const renewedCount = members.filter((m) => m.membershipHistory.length > 1).length;
    const renewalRate = members.length ? Math.round((renewedCount / members.length) * 100) : 0;
    const convertedLeads = leads.filter((l) => l.stage === "Converted").length;
    const leadConvRate = leads.length ? Math.round((convertedLeads / leads.length) * 100) : 0;
    const arpm = activeMembersCount > 0 ? Math.round(totalRevenue / activeMembersCount) : 0;
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    const memberGrowthCount = members.filter((m) => {
      const joinDate = new Date(`${m.joinDate}T00:00:00`);
      return !Number.isNaN(joinDate.getTime()) && joinDate >= thirtyDaysAgo;
    }).length;

    return {
      totalRevenue,
      totalExpenses,
      netProfit,
      activeMembersCount,
      expiredCount,
      renewalRate,
      leadConvRate,
      arpm,
      memberGrowthCount,
      paidPaymentCount: paidPayments.length,
      renewedCount,
    };
  }, [payments, expenses, members, leads]);

  const revenueSeries = useMemo(() => {
    return buildRevenueSeries(payments, granularity);
  }, [payments, granularity]);

  const revenueByPlan = useMemo(() => {
    const map = new Map<string, number>();
    payments.forEach((p) => {
      if (p.status !== "Paid" && p.status !== "Partially Paid") return;
      map.set(p.planName, (map.get(p.planName) ?? 0) + (p.amountPaid ?? p.amount));
    });
    return Array.from(map.entries()).map(([name, value]) => ({ name, value }));
  }, [payments]);

  const revenueByMethod = useMemo(() => {
    const map = new Map<string, number>();
    payments.forEach((p) => {
      if (p.status !== "Paid" && p.status !== "Partially Paid") return;
      map.set(p.method, (map.get(p.method) ?? 0) + (p.amountPaid ?? p.amount));
    });
    return Array.from(map.entries()).map(([name, value]) => ({ name, value }));
  }, [payments]);

  const revenueByBranch = useMemo(() => {
    return gymBranches.map((br) => {
      const rev = allPayments
        .filter((p) => p.branchId === br.id && (p.status === "Paid" || p.status === "Partially Paid"))
        .reduce((s, p) => s + (p.amountPaid ?? p.amount), 0);
      const exp = allExpenses.filter((e) => e.branchId === br.id).reduce((s, e) => s + e.amount, 0);
      return {
        branch: br.code,
        name: br.name,
        revenue: rev,
        expenses: exp,
        attendance: allAttendance.filter((a) => a.branchId === br.id && a.status === "Granted").length,
      };
    });
  }, [gymBranches, allPayments, allExpenses, allAttendance]);

  const membershipMetrics = useMemo(() => {
    const active = members.filter((m) => m.status === "Active").length;
    const expiring = members.filter((m) => m.status === "Expiring Soon").length;
    const expired = members.filter((m) => m.status === "Expired").length;
    const frozen = members.filter((m) => m.status === "Frozen").length;
    const cancelled = members.filter((m) => m.status === "Suspended").length;
    const retentionRate = members.length ? Math.round(((active + expiring + frozen) / members.length) * 100) : 0;
    const churnRate = 100 - retentionRate;
    return { active, expiring, expired, frozen, cancelled, retentionRate, churnRate };
  }, [members]);

  const peakHoursData = useMemo(() => {
    const slots = [
      { slot: "6-8 AM", start: 6, end: 8, visits: 0 },
      { slot: "8-10 AM", start: 8, end: 10, visits: 0 },
      { slot: "10-12 PM", start: 10, end: 12, visits: 0 },
      { slot: "12-4 PM", start: 12, end: 16, visits: 0 },
      { slot: "4-6 PM", start: 16, end: 18, visits: 0 },
      { slot: "6-8 PM", start: 18, end: 20, visits: 0 },
      { slot: "8-10 PM", start: 20, end: 22, visits: 0 },
    ];
    attendance.forEach((item) => {
      if (item.status !== "Granted") return;
      const hour = getCheckInHour(item.checkInTime);
      const slot = slots.find((entry) => hour !== null && hour >= entry.start && hour < entry.end);
      if (slot) slot.visits += 1;
    });
    return slots.map(({ slot, visits }) => ({ slot, visits }));
  }, [attendance]);

  const leadSourceStats = useMemo(() => {
    const map = new Map<string, { total: number; converted: number }>();
    leads.forEach((l) => {
      const cur = map.get(l.source) ?? { total: 0, converted: 0 };
      cur.total += 1;
      if (l.stage === "Converted") cur.converted += 1;
      map.set(l.source, cur);
    });
    return Array.from(map.entries()).map(([source, d]) => ({
      source,
      leads: d.total,
      converted: d.converted,
    }));
  }, [leads]);

  const trainerMetrics = useMemo(() => {
    const payrollTotal = payroll.reduce((s, p) => s + p.netPay, 0);
    const presentStaff = staffAttendance.filter((s) => s.status === "Present" || s.status === "Late").length;
    const staffAttPct = staffAttendance.length ? Math.round((presentStaff / staffAttendance.length) * 100) : 0;
    const ptRevenue = payments
      .filter(
        (payment) =>
          (payment.status === "Paid" || payment.status === "Partially Paid") &&
          /personal training|\bpt\b/i.test(payment.planName)
      )
      .reduce((sum, payment) => sum + (payment.amountPaid ?? payment.amount), 0);
    return {
      payrollTotal,
      staffAttPct,
      ptRevenue,
      chart: trainers.map((t) => ({
        name: t.name.split(" ")[0],
        sessions: t.monthlySessionsCompleted,
        clients: t.activeClients,
      })),
    };
  }, [payroll, staffAttendance, payments, trainers]);

  const handleExportReport = () => {
    exportRowsToCsv(
      `pulsefit-analytics-${activeTab}.csv`,
      ["Branch", "Revenue (INR)", "Expenses (INR)", "Check-ins Logged"],
      revenueByBranch.map((r) => [r.name, r.revenue, r.expenses, r.attendance])
    );
    toast.success("Analytics summary exported to CSV.");
  };

  return (
    <div className="space-y-6">
      {/* Filter Header */}
      <div className="flex flex-col gap-3 rounded-xl border border-[#E4EAE5] bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="default">
            Workspace Records
          </Badge>
          <span className="text-xs text-[#84918D]">
            Calculated from records currently loaded for this workspace.
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SelectField
            value={branchFilter}
            onChange={(e) => setBranchFilter(e.target.value)}
            className="w-[190px]"
            options={[
              { label: "All Branches", value: "all" },
              ...gymBranches.map((b) => ({ label: b.name, value: b.id })),
            ]}
          />

          <SelectField
            value={granularity}
            onChange={(e) => setGranularity(e.target.value as typeof granularity)}
            className="w-[130px]"
            options={[
              { label: "Daily", value: "daily" },
              { label: "Weekly", value: "weekly" },
              { label: "Monthly", value: "monthly" },
              { label: "Yearly", value: "yearly" },
            ]}
          />

          <Button
            variant={comparePrev ? "default" : "outline"}
            size="sm"
            onClick={() => setComparePrev((v) => !v)}
            className={comparePrev ? "bg-[#202C2B] text-white hover:bg-[#064943]" : ""}
          >
            {comparePrev ? "Comparing Previous" : "Compare Off"}
          </Button>

          <Button variant="outline" size="sm" onClick={handleExportReport}>
            <Download className="mr-1.5 h-3.5 w-3.5" />
            Export CSV
          </Button>
        </div>
      </div>

      {/* 8 Requested KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          title="Total Revenue"
          value={formatINR(kpis.totalRevenue)}
          delta={`${kpis.paidPaymentCount} paid records`}
          deltaType="neutral"
          subtitle="Collected member & PT fees"
          icon={IndianRupee}
        />
        <KpiCard
          title="Net Profit"
          value={formatINR(kpis.netProfit)}
          delta={kpis.netProfit >= 0 ? "Positive margin" : "Deficit"}
          deltaType={kpis.netProfit >= 0 ? "up" : "down"}
          subtitle="Revenue minus operating expenses"
          icon={TrendingUp}
        />
        <KpiCard
          title="Total Expenses"
          value={formatINR(kpis.totalExpenses)}
          delta={`${expenses.length} entries`}
          deltaType="neutral"
          subtitle="Rent, utilities, salaries & ops"
          icon={Wallet}
        />
        <KpiCard
          title="Active Members"
          value={String(kpis.activeMembersCount)}
          delta={`+${kpis.memberGrowthCount} joins (30d)`}
          deltaType="up"
          subtitle={`of ${members.length} total members`}
          icon={Users}
        />
        <KpiCard
          title="Member Growth"
          value={`+${kpis.memberGrowthCount} joins`}
          delta="Last 30 days"
          deltaType="neutral"
          subtitle="Based on member join dates"
          icon={ArrowUpRight}
        />
        <KpiCard
          title="Renewal Rate"
          value={`${kpis.renewalRate}%`}
          delta={`${kpis.renewedCount} recorded renewals`}
          deltaType="neutral"
          subtitle="Members with renewal history"
          icon={UserCheck}
        />
        <KpiCard
          title="Lead Conversion Rate"
          value={`${kpis.leadConvRate}%`}
          delta={`${leads.filter((l) => l.stage === "Converted").length}/${leads.length} converted`}
          deltaType="up"
          subtitle="Enquiry to paid member"
          icon={Target}
        />
        <KpiCard
          title="Avg Revenue / Member"
          value={formatINR(kpis.arpm)}
          delta="From paid records"
          deltaType="neutral"
          subtitle="Blended across active plans"
          icon={Activity}
        />
      </div>

      {/* Sub-Section Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList className="flex flex-wrap h-auto gap-1 bg-white border border-[#E4EAE5] p-1">
          <TabsTrigger value="revenue">Revenue Analytics</TabsTrigger>
          <TabsTrigger value="membership">Membership & Retention</TabsTrigger>
          <TabsTrigger value="attendance">Attendance & Peak Hours</TabsTrigger>
          <TabsTrigger value="crm-staff">CRM & Staff Performance</TabsTrigger>
        </TabsList>

        <TabsContent value="revenue" className="space-y-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <ChartCard
              title="Revenue Trend & Period Comparison"
              description={`Recorded ${granularity} revenue from paid payments`}
              className="lg:col-span-2"
            >
              <div className="h-[280px] w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={revenueSeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E4EAE5" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 12, fill: "#84918D" }} />
                    <YAxis
                      tick={{ fontSize: 11, fill: "#84918D" }}
                      tickFormatter={(v) => `₹${Math.round(v / 1000)}k`}
                    />
                    <Tooltip formatter={(value) => formatINR(Number(value ?? 0))} />
                    <Legend />
                    <Area
                      type="monotone"
                      dataKey="current"
                      name="Current Period"
                      stroke="#075B55"
                      fill="#075B55"
                      fillOpacity={0.14}
                      strokeWidth={2}
                    />
                    {comparePrev && (
                      <Area
                        type="monotone"
                        dataKey="previous"
                        name="Previous Period"
                        stroke="#84918D"
                        fill="#84918D"
                        fillOpacity={0.06}
                        strokeDasharray="4 4"
                        strokeWidth={1.8}
                      />
                    )}
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </ChartCard>

            <ChartCard title="Revenue by Payment Method" description="UPI, Card, Bank Transfer & Cash">
              <div className="h-[280px] w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={revenueByMethod}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={55}
                      outerRadius={88}
                      paddingAngle={3}
                    >
                      {revenueByMethod.map((entry, idx) => (
                        <Cell key={entry.name} fill={COLORS[idx % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(value) => formatINR(Number(value ?? 0))} />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </ChartCard>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <ChartCard title="Revenue by Membership Plan" description="Contribution per tier">
              <div className="h-[260px] w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={revenueByPlan} layout="vertical" margin={{ left: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E4EAE5" horizontal={false} />
                    <XAxis type="number" tickFormatter={(v) => `₹${Math.round(v / 1000)}k`} tick={{ fontSize: 11 }} />
                    <YAxis type="category" dataKey="name" width={135} tick={{ fontSize: 11, fill: "#202C2B" }} />
                    <Tooltip formatter={(value) => formatINR(Number(value ?? 0))} />
                    <Bar dataKey="value" name="Revenue" fill="#075B55" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ChartCard>

            <ChartCard title="Revenue vs Expenses by Branch" description="Branch-level totals from recorded payments and expenses">
              <div className="h-[260px] w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={revenueByBranch}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E4EAE5" vertical={false} />
                    <XAxis dataKey="branch" tick={{ fontSize: 12, fill: "#84918D" }} />
                    <YAxis tickFormatter={(v) => `₹${Math.round(v / 1000)}k`} tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(value) => formatINR(Number(value ?? 0))} />
                    <Legend />
                    <Bar dataKey="revenue" name="Revenue" fill="#075B55" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="expenses" name="Expenses" fill="#202C2B" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ChartCard>
          </div>
        </TabsContent>

        <TabsContent value="membership" className="space-y-4">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-6">
            <Card className="p-4 border-[#E4EAE5]">
              <p className="text-xs text-[#84918D]">New Joins</p>
              <p className="mt-1 text-2xl font-semibold text-[#202C2B]">{kpis.memberGrowthCount}</p>
            </Card>
            <Card className="p-4 border-[#E4EAE5]">
              <p className="text-xs text-[#84918D]">Renewed Members</p>
              <p className="mt-1 text-2xl font-semibold text-[#202C2B]">
                {members.filter((m) => m.membershipHistory.length > 1).length}
              </p>
            </Card>
            <Card className="p-4 border-[#E4EAE5]">
              <p className="text-xs text-[#84918D]">Expired</p>
              <p className="mt-1 text-2xl font-semibold text-[#D96C6C]">{membershipMetrics.expired}</p>
            </Card>
            <Card className="p-4 border-[#E4EAE5]">
              <p className="text-xs text-[#84918D]">Frozen / Cancelled</p>
              <p className="mt-1 text-2xl font-semibold text-[#202C2B]">
                {membershipMetrics.frozen + membershipMetrics.cancelled}
              </p>
            </Card>
            <Card className="p-4 border-[#E4EAE5]">
              <p className="text-xs text-[#84918D]">Retention Rate</p>
              <p className="mt-1 text-2xl font-semibold text-[#27845C]">{membershipMetrics.retentionRate}%</p>
            </Card>
            <Card className="p-4 border-[#E4EAE5]">
              <p className="text-xs text-[#84918D]">Churn Rate</p>
              <p className="mt-1 text-2xl font-semibold text-[#D4A72C]">{membershipMetrics.churnRate}%</p>
            </Card>
          </div>

          <ChartCard title="Active Plan Subscribers" description="Active member count by plan">
            <div className="h-[260px] w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={plans}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E4EAE5" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#84918D" }} />
                  <YAxis tick={{ fontSize: 11, fill: "#84918D" }} />
                  <Tooltip />
                  <Bar dataKey="activeSubscribers" name="Subscribers" fill="#075B55" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </ChartCard>
        </TabsContent>

        <TabsContent value="attendance" className="space-y-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <ChartCard title="Peak Gym Hours Distribution" description="Recorded check-ins grouped by time of day">
              <div className="h-[260px] w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={peakHoursData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E4EAE5" vertical={false} />
                    <XAxis dataKey="slot" tick={{ fontSize: 11, fill: "#84918D" }} />
                    <YAxis tick={{ fontSize: 11, fill: "#84918D" }} />
                    <Tooltip />
                    <Bar dataKey="visits" name="Avg Check-ins" fill="#075B55" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ChartCard>

            <ChartCard title="Branch-wise Logged Attendance" description="Verified check-ins per branch">
              <div className="h-[260px] w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={revenueByBranch}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E4EAE5" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#84918D" }} />
                    <YAxis tick={{ fontSize: 11, fill: "#84918D" }} />
                    <Tooltip />
                    <Bar dataKey="attendance" name="Check-ins" fill="#202C2B" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ChartCard>
          </div>
          <Card className="p-4 border-[#E4EAE5] flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-[#202C2B]">Visit Frequency Summary</p>
              <p className="text-xs text-[#84918D]">
                Logged {attendance.filter((item) => item.status === "Granted").length} check-ins in current scope · Avg member frequency:{" "}
                {(
                  members.reduce((s, m) => s + m.visitsThisMonth, 0) / Math.max(1, members.length)
                ).toFixed(1)}{" "}
                visits/month.
              </p>
            </div>
            <Badge variant="neutral">
              Busiest time: {peakHoursData.some((item) => item.visits > 0)
                ? peakHoursData.reduce((peak, item) => (item.visits > peak.visits ? item : peak), peakHoursData[0]).slot
                : "No recorded check-ins"}
            </Badge>
          </Card>
        </TabsContent>

        <TabsContent value="crm-staff" className="space-y-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <ChartCard title="CRM Lead Sources & Conversions" description="Acquisition vs converted members">
              <div className="h-[260px] w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={leadSourceStats}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E4EAE5" vertical={false} />
                    <XAxis dataKey="source" tick={{ fontSize: 11, fill: "#84918D" }} />
                    <YAxis tick={{ fontSize: 11, fill: "#84918D" }} />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="leads" name="Total Leads" fill="#202C2B" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="converted" name="Converted" fill="#075B55" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ChartCard>

            <ChartCard title="Trainer Sessions & Active Clients" description="Recorded trainer sessions and active clients">
              <div className="h-[260px] w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={trainerMetrics.chart}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E4EAE5" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#84918D" }} />
                    <YAxis tick={{ fontSize: 11, fill: "#84918D" }} />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="sessions" name="PT Sessions" fill="#075B55" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="clients" name="Active PT Clients" fill="#27845C" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ChartCard>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Card className="p-4 border-[#E4EAE5]">
              <p className="text-xs text-[#84918D]">Staff Attendance Rate</p>
              <p className="mt-1 text-2xl font-semibold text-[#202C2B]">{trainerMetrics.staffAttPct}%</p>
            </Card>
            <Card className="p-4 border-[#E4EAE5]">
              <p className="text-xs text-[#84918D]">Personal Training Revenue</p>
              <p className="mt-1 text-2xl font-semibold text-[#075B55]">{formatINR(trainerMetrics.ptRevenue)}</p>
            </Card>
            <Card className="p-4 border-[#E4EAE5]">
              <p className="text-xs text-[#84918D]">Payroll Expense</p>
              <p className="mt-1 text-2xl font-semibold text-[#202C2B]">{formatINR(trainerMetrics.payrollTotal)}</p>
            </Card>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
