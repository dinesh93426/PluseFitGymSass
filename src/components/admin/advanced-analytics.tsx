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

export function AdvancedAnalyticsView() {
  const { activeGymId, gymBranches, activeBranchId } = useTenantContext();
  const [branchFilter, setBranchFilter] = useState<string>(activeBranchId);
  const [granularity, setGranularity] = useState<"daily" | "weekly" | "monthly" | "yearly">("monthly");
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
    const totalRevenue = paidPayments.reduce((sum, p) => sum + p.amount, 0);
    const totalExpenses = expenses.reduce((sum, e) => sum + e.amount, 0);
    const netProfit = totalRevenue - totalExpenses;
    const activeMembersCount = members.filter((m) => m.status === "Active" || m.status === "Expiring Soon").length;
    const expiredCount = members.filter((m) => m.status === "Expired").length;
    const renewedCount = members.filter((m) => m.membershipHistory.length > 1).length;
    const renewalRate = members.length
      ? Math.round(((renewedCount + activeMembersCount * 0.45) / Math.max(1, members.length)) * 100)
      : 0;
    const convertedLeads = leads.filter((l) => l.stage === "Converted").length;
    const leadConvRate = leads.length ? Math.round((convertedLeads / leads.length) * 100) : 0;
    const arpm = activeMembersCount > 0 ? Math.round(totalRevenue / activeMembersCount) : 0;
    const memberGrowthPct = members.filter((m) => m.joinDate >= "2026-10-01").length;

    return {
      totalRevenue,
      totalExpenses,
      netProfit,
      activeMembersCount,
      expiredCount,
      renewalRate: Math.min(96, renewalRate),
      leadConvRate,
      arpm,
      memberGrowthCount: memberGrowthPct,
    };
  }, [payments, expenses, members, leads]);

  const revenueSeries = useMemo(() => {
    const scale = branchFilter === "all" ? 1 : 0.42;
    if (granularity === "daily") {
      return [
        { label: "Mon", current: Math.round(68000 * scale), previous: Math.round(59000 * scale) },
        { label: "Tue", current: Math.round(74000 * scale), previous: Math.round(63000 * scale) },
        { label: "Wed", current: Math.round(81000 * scale), previous: Math.round(71000 * scale) },
        { label: "Thu", current: Math.round(69500 * scale), previous: Math.round(64000 * scale) },
        { label: "Fri", current: Math.round(92000 * scale), previous: Math.round(78000 * scale) },
        { label: "Sat", current: Math.round(118000 * scale), previous: Math.round(96000 * scale) },
        { label: "Sun", current: Math.round(64000 * scale), previous: Math.round(55000 * scale) },
      ];
    }
    if (granularity === "weekly") {
      return [
        { label: "Week 1", current: Math.round(310000 * scale), previous: Math.round(285000 * scale) },
        { label: "Week 2", current: Math.round(365000 * scale), previous: Math.round(320000 * scale) },
        { label: "Week 3", current: Math.round(342000 * scale), previous: Math.round(310000 * scale) },
        { label: "Week 4", current: Math.round(428000 * scale), previous: Math.round(375000 * scale) },
      ];
    }
    if (granularity === "yearly") {
      return [
        { label: "FY 23-24", current: Math.round(9800000 * scale), previous: Math.round(7400000 * scale) },
        { label: "FY 24-25", current: Math.round(13200000 * scale), previous: Math.round(9800000 * scale) },
        { label: "FY 25-26", current: Math.round(16850000 * scale), previous: Math.round(13200000 * scale) },
      ];
    }
    return [
      { label: "Jul", current: Math.round(1140000 * scale), previous: Math.round(980000 * scale) },
      { label: "Aug", current: Math.round(1210000 * scale), previous: Math.round(1040000 * scale) },
      { label: "Sep", current: Math.round(1190000 * scale), previous: Math.round(1090000 * scale) },
      { label: "Oct", current: Math.round(1360000 * scale), previous: Math.round(1150000 * scale) },
      { label: "Nov", current: Math.round(1420000 * scale), previous: Math.round(1230000 * scale) },
      { label: "Dec", current: Math.round(Math.max(kpis.totalRevenue, 1485000 * scale)), previous: Math.round(1290000 * scale) },
    ];
  }, [granularity, branchFilter, kpis.totalRevenue]);

  const revenueByPlan = useMemo(() => {
    const map = new Map<string, number>();
    payments.forEach((p) => {
      if (p.status === "Refunded") return;
      map.set(p.planName, (map.get(p.planName) ?? 0) + p.amount);
    });
    if (map.size === 0) {
      return plans.map((p) => ({ name: p.name, value: p.priceInr * Math.max(1, Math.round(p.activeSubscribers / 4)) }));
    }
    return Array.from(map.entries()).map(([name, value]) => ({ name, value }));
  }, [payments, plans]);

  const revenueByMethod = useMemo(() => {
    const map = new Map<string, number>();
    payments.forEach((p) => {
      if (p.status === "Refunded") return;
      map.set(p.method, (map.get(p.method) ?? 0) + p.amount);
    });
    return Array.from(map.entries()).map(([name, value]) => ({ name, value }));
  }, [payments]);

  const revenueByBranch = useMemo(() => {
    return gymBranches.map((br) => {
      const rev = allPayments
        .filter((p) => p.branchId === br.id && p.status !== "Refunded")
        .reduce((s, p) => s + p.amount, 0);
      const exp = allExpenses.filter((e) => e.branchId === br.id).reduce((s, e) => s + e.amount, 0);
      return {
        branch: br.code,
        name: br.name,
        revenue: rev || Math.round(br.monthlyRevenueTarget * 0.85),
        expenses: exp,
        attendance: allAttendance.filter((a) => a.branchId === br.id).length,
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
    return [
      { slot: "6-8 AM", visits: 112 },
      { slot: "8-10 AM", visits: 74 },
      { slot: "10-12 PM", visits: 38 },
      { slot: "12-4 PM", visits: 29 },
      { slot: "4-6 PM", visits: 68 },
      { slot: "6-8 PM", visits: 138 },
      { slot: "8-10 PM", visits: 61 },
    ];
  }, []);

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
    const staffAttPct = staffAttendance.length ? Math.round((presentStaff / staffAttendance.length) * 100) : 92;
    const ptRevenue = trainers.reduce((s, t) => s + t.monthlySessionsCompleted * 1200, 0);
    return {
      payrollTotal,
      staffAttPct,
      ptRevenue,
      chart: trainers.map((t) => ({
        name: t.name.split(" ")[0],
        sessions: t.monthlySessionsCompleted,
        ptRevenue: t.monthlySessionsCompleted * 1200,
        clients: t.activeClients,
      })),
    };
  }, [payroll, staffAttendance, trainers]);

  const handleExportReport = () => {
    exportRowsToCsv(
      `pulsefit-analytics-${activeTab}-demo.csv`,
      ["Branch", "Revenue (INR)", "Expenses (INR)", "Check-ins Logged"],
      revenueByBranch.map((r) => [r.name, r.revenue, r.expenses, r.attendance])
    );
    toast.success("Analytics summary exported to CSV (Demo Data).");
  };

  return (
    <div className="space-y-6">
      {/* Demo & Filter Header */}
      <div className="flex flex-col gap-3 rounded-xl border border-[#E4EAE5] bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="default">
            Demo Analytics Data
          </Badge>
          <span className="text-xs text-[#84918D]">
            Real-time rollups across memberships, invoices, attendance, CRM & payroll.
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
          title="Total Revenue (Demo)"
          value={formatINR(kpis.totalRevenue)}
          delta="+14.2%"
          deltaType="up"
          subtitle="Collected member & PT fees"
          icon={IndianRupee}
        />
        <KpiCard
          title="Net Profit (Demo)"
          value={formatINR(kpis.netProfit)}
          delta={kpis.netProfit >= 0 ? "Positive margin" : "Deficit"}
          deltaType={kpis.netProfit >= 0 ? "up" : "down"}
          subtitle="Revenue minus operating expenses"
          icon={TrendingUp}
        />
        <KpiCard
          title="Total Expenses (Demo)"
          value={formatINR(kpis.totalExpenses)}
          delta={`${expenses.length} entries`}
          deltaType="neutral"
          subtitle="Rent, utilities, salaries & ops"
          icon={Wallet}
        />
        <KpiCard
          title="Active Members"
          value={String(kpis.activeMembersCount)}
          delta={`+${kpis.memberGrowthCount} recent`}
          deltaType="up"
          subtitle={`of ${members.length} total members`}
          icon={Users}
        />
        <KpiCard
          title="Member Growth"
          value={`+${kpis.memberGrowthCount} joins`}
          delta="+11.8%"
          deltaType="up"
          subtitle="Joined since Oct 2026"
          icon={ArrowUpRight}
        />
        <KpiCard
          title="Renewal Rate"
          value={`${kpis.renewalRate}%`}
          delta="+3.4% MoM"
          deltaType="up"
          subtitle="Estimated cycle retention"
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
          delta="Demo ARPM"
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
              description={`Showing ${granularity} revenue (INR) — simulated dataset`}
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

            <ChartCard title="Revenue vs Expenses by Branch" description="Branch-level operating margin (Demo)">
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
            <ChartCard title="Peak Gym Hours Distribution" description="Hourly floor occupancy pattern (Demo)">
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
                Logged {attendance.length} check-ins in current scope · Avg member frequency:{" "}
                {(
                  members.reduce((s, m) => s + m.visitsThisMonth, 0) / Math.max(1, members.length)
                ).toFixed(1)}{" "}
                visits/month.
              </p>
            </div>
            <Badge variant="neutral">Morning & Evening Peaks: 6–8 AM & 6–8 PM</Badge>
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

            <ChartCard title="Trainer Sessions & PT Revenue" description="Monthly sessions & estimated PT billing (Demo)">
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
              <p className="text-xs text-[#84918D]">Personal Training Revenue (Demo)</p>
              <p className="mt-1 text-2xl font-semibold text-[#075B55]">{formatINR(trainerMetrics.ptRevenue)}</p>
            </Card>
            <Card className="p-4 border-[#E4EAE5]">
              <p className="text-xs text-[#84918D]">Monthly Payroll Expense (Demo)</p>
              <p className="mt-1 text-2xl font-semibold text-[#202C2B]">{formatINR(trainerMetrics.payrollTotal)}</p>
            </Card>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
