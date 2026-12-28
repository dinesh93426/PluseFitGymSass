"use client";

import React, { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  Building2,
  Calendar,
  CreditCard,
  Download,
  IndianRupee,
  MapPin,
  ScanLine,
  UserPlus,
  Users,
  WalletCards,
} from "lucide-react";
import { exportRowsToCsv } from "@/components/marketing/marketing-helpers";
import { KpiCard } from "@/components/shared/kpi-card";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";

const ChartSkeleton = () => (
  <Card className="lg:col-span-6 p-6">
    <Skeleton className="h-5 w-44" />
    <Skeleton className="mt-4 h-56 w-full rounded-xl" />
  </Card>
);

const RevenueAnalyticsCard = dynamic(
  () => import("@/components/dashboard/revenue-analytics-card").then((m) => m.RevenueAnalyticsCard),
  { ssr: false, loading: () => <ChartSkeleton /> }
);
const MembershipAnalyticsCard = dynamic(
  () => import("@/components/dashboard/membership-analytics-card").then((m) => m.MembershipAnalyticsCard),
  { ssr: false, loading: () => <ChartSkeleton /> }
);
const AttendanceAnalyticsCard = dynamic(
  () => import("@/components/dashboard/attendance-analytics-card").then((m) => m.AttendanceAnalyticsCard),
  { ssr: false, loading: () => <ChartSkeleton /> }
);
const RecentTransactionsTableCard = dynamic(
  () =>
    import("@/components/dashboard/renewals-and-transactions").then(
      (m) => m.RecentTransactionsTableCard
    ),
  { ssr: false, loading: () => <ChartSkeleton /> }
);
const RenewalsTableCard = dynamic(
  () => import("@/components/dashboard/renewals-and-transactions").then((m) => m.RenewalsTableCard),
  { ssr: false, loading: () => <ChartSkeleton /> }
);
const AiBusinessInsightsCard = dynamic(
  () => import("@/components/dashboard/crm-ai-activities").then((m) => m.AiBusinessInsightsCard),
  { ssr: false, loading: () => <ChartSkeleton /> }
);
const CrmOverviewCard = dynamic(
  () => import("@/components/dashboard/crm-ai-activities").then((m) => m.CrmOverviewCard),
  { ssr: false, loading: () => <ChartSkeleton /> }
);
const RecentActivitiesTimeline = dynamic(
  () => import("@/components/dashboard/crm-ai-activities").then((m) => m.RecentActivitiesTimeline),
  { ssr: false, loading: () => <ChartSkeleton /> }
);
import { useAuthStore } from "@/store/useAuthStore";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { analyticsService } from "@/services/analytics.service";
import { formatDate, formatINR } from "@/lib/format";
import { toast } from "sonner";

type DateRangeKey = "7d" | "30d" | "90d" | "6m";

export default function DashboardClient() {
  const { activeGym, activeGymId, activeBranchId, gymBranches, filterByScope } =
    useTenantContext();
  const authUser = useAuthStore((s) => s.user);
  const setAuthBranch = useAuthStore((s) => s.setSelectedBranchId);
  const members = useGymStore((s) => s.members);
  const plans = useGymStore((s) => s.plans);
  const payments = useGymStore((s) => s.payments);
  const invoices = useGymStore((s) => s.invoices);
  const attendance = useGymStore((s) => s.attendance);
  const leads = useGymStore((s) => s.leads);
  const setActiveBranch = useGymStore((s) => s.setActiveBranch);
  const hydrateFromBackend = useGymStore((s) => s.hydrateFromBackend);
  const sendQuickWhatsApp = useGymStore((s) => s.sendQuickWhatsApp);

  const [dateRange, setDateRange] = useState<DateRangeKey>("30d");
  const [isRefreshing, setIsRefreshing] = useState(true);
  const [refreshTick, setRefreshTick] = useState(0);
  const [backendOverview, setBackendOverview] = useState<Record<string, unknown> | null>(null);

  React.useEffect(() => {
    const branchParam = activeBranchId === "all" ? undefined : activeBranchId;
    const days = dateRange === "7d" ? 7 : dateRange === "30d" ? 30 : dateRange === "90d" ? 90 : 180;
    const dateFrom = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    let cancelled = false;
    analyticsService
      .getOverview({ branchId: branchParam, dateFrom })
      .then((data) => {
        if (!cancelled) setBackendOverview(data);
      })
      .catch(() => {
        if (!cancelled) {
          toast.error("Live dashboard analytics could not be loaded. Showing synced data instead.");
        }
      })
      .finally(() => {
        if (!cancelled) setIsRefreshing(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeBranchId, dateRange, refreshTick]);

  const triggerFilterRefresh = () => {
    setIsRefreshing(true);
    setRefreshTick((t) => t + 1);
    void hydrateFromBackend(activeBranchId).finally(() => setIsRefreshing(false));
  };

  const scopedMembers = useMemo(() => filterByScope(members), [filterByScope, members]);
  const scopedPayments = useMemo(() => filterByScope(payments), [filterByScope, payments]);
  const scopedInvoices = useMemo(() => filterByScope(invoices), [filterByScope, invoices]);
  const scopedAttendance = useMemo(() => filterByScope(attendance), [filterByScope, attendance]);
  const scopedLeads = useMemo(() => filterByScope(leads), [filterByScope, leads]);
  const gymPlans = useMemo(() => plans.filter((p) => p.gymId === activeGymId), [plans, activeGymId]);

  const revOverview = (backendOverview?.revenue as Record<string, unknown> | undefined) ?? {};
  const revBilling = (revOverview.billingSummary as Record<string, unknown> | undefined) ?? {};
  const revComparisons = (revOverview.comparisons as Record<string, unknown> | undefined) ?? {};
  const retentionOverview = (backendOverview?.retention as Record<string, unknown> | undefined) ?? {};
  const attOverview = (backendOverview?.attendance as Record<string, unknown> | undefined) ?? {};
  const leadOverview = (backendOverview?.leads as Record<string, unknown> | undefined) ?? {};

  const now = new Date();
  const currentMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const sevenDaysAgo = new Date(now);
  sevenDaysAgo.setDate(now.getDate() - 6);
  const sevenDaysAgoKey = `${sevenDaysAgo.getFullYear()}-${String(sevenDaysAgo.getMonth() + 1).padStart(2, "0")}-${String(sevenDaysAgo.getDate()).padStart(2, "0")}`;
  const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

  const activeMembersCount = Number(
    retentionOverview.activeMembers ??
      scopedMembers.filter((m) => m.status === "Active" || m.status === "Expiring Soon").length
  );
  const totalBaseMembers = Number(retentionOverview.totalMembers ?? scopedMembers.length);

  const collectedThisMonthInStore = scopedPayments
    .filter((p) => p.status === "Paid" && p.date.slice(0, 7) === currentMonthKey)
    .reduce((sum, p) => sum + p.amount, 0);
  const collectedLastSevenDaysInStore = scopedPayments
    .filter((p) => p.status === "Paid" && p.date >= sevenDaysAgoKey && p.date <= todayKey)
    .reduce((sum, p) => sum + p.amount, 0);
  const displayedRevenue = Number(
    dateRange === "7d"
      ? revComparisons.weeklyNetRevenueInr ?? collectedLastSevenDaysInStore
      : revComparisons.currentMonthNetRevenueInr ?? collectedThisMonthInStore
  );
  const prevMonthRevenue = Number(revComparisons.previousMonthNetRevenueInr ?? 0);

  const unpaidInvoices = scopedInvoices.filter((inv) => {
    if (inv.status === "Paid") return false;
    const due = inv.balanceDue ?? Math.max(0, inv.total - (inv.amountPaid ?? 0));
    return due > 0;
  });
  const invoicePendingAmount = unpaidInvoices.reduce(
    (sum, inv) => sum + (inv.balanceDue ?? Math.max(0, inv.total - (inv.amountPaid ?? 0))),
    0
  );
  const memberIdsWithOpenInvoices = new Set(unpaidInvoices.map((inv) => inv.memberId));
  const extraMemberPending = scopedMembers.filter(
    (m) => (m.pendingDue ?? 0) > 0 && !memberIdsWithOpenInvoices.has(m.id)
  );
  const memberPendingAmount = extraMemberPending.reduce((sum, m) => sum + Math.max(0, m.pendingDue ?? 0), 0);
  const memberPendingCount = extraMemberPending.length;
  const paymentPendingAmount = scopedPayments
    .filter(
      (p) =>
        (p.status === "Pending" || p.status === "Overdue" || p.status === "Partially Paid") &&
        !memberIdsWithOpenInvoices.has(p.memberId)
    )
    .reduce((sum, p) => sum + Math.max(0, p.amount - (p.amountPaid ?? 0)), 0);
  const paymentPendingCount = scopedPayments.filter(
    (p) => p.status !== "Paid" && p.status !== "Refunded" && !memberIdsWithOpenInvoices.has(p.memberId)
  ).length;

  const storePendingAmount =
    invoicePendingAmount > 0
      ? invoicePendingAmount + memberPendingAmount
      : memberPendingAmount > 0
        ? memberPendingAmount
        : paymentPendingAmount;
  const storePendingCount =
    unpaidInvoices.length > 0
      ? unpaidInvoices.length + memberPendingCount
      : memberPendingCount > 0
        ? memberPendingCount
        : paymentPendingCount;

  const hasLiveBillingPending =
    backendOverview !== null && typeof revBilling.outstandingDuesInr === "number";
  const pendingAmount = hasLiveBillingPending
    ? Math.max(0, Number(revBilling.outstandingDuesInr))
    : storePendingAmount;
  const pendingCount = hasLiveBillingPending
    ? Math.max(0, Number(revBilling.outstandingInvoiceCount ?? 0))
    : storePendingCount;

  const localTodayCheckIns = scopedAttendance.filter((a) => {
    if (a.status.startsWith("Denied")) return false;
    const d = new Date(a.checkInTime);
    if (Number.isNaN(d.getTime())) return false;
    const rowKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    return rowKey === todayKey;
  }).length;

  const todayCheckIns = Number(attOverview.todayTotalCheckIns ?? localTodayCheckIns);

  const openLeadsCount = Number(
    leadOverview.openLeads ??
      scopedLeads.filter((l) => l.stage !== "Lost" && l.stage !== "Converted").length
  );

  const ownerFirstName = (authUser?.fullName || "Owner").split(/\s+/)[0];
  const todayLabel = new Date().toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  const upcomingRenewals = useMemo(
    () =>
      scopedMembers.filter(
        (m) => m.status === "Expiring Soon" || m.status === "Expired"
      ),
    [scopedMembers]
  );

  const inactiveCount = scopedMembers.filter((m) => m.visitsThisMonth <= 2).length;

  return (
    <div className="dashboard-page space-y-6">
      {/* 1. Deep Teal Owner Dashboard Hero Header */}
      <div className="dashboard-hero flex flex-col gap-4 rounded-2xl border border-[#064943] bg-[#075B55] p-5 text-white shadow-[0_6px_20px_rgba(7,91,85,0.12)] sm:p-6 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#DCECE5]">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#0B7168] px-2.5 py-0.5 font-medium text-[#A8D5C8]">
              <Calendar className="h-3.5 w-3.5" />
              {todayLabel}
            </span>
            <span className="text-[#A8D5C8]">·</span>
            <span className="font-medium text-white">{activeGym?.name}</span>
          </div>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-white sm:text-[28px] leading-tight">
            Good afternoon, {ownerFirstName}
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-[#DCECE5]">
            Live operational, financial, and AI retention briefing across{" "}
            {activeBranchId === "all"
              ? `all ${gymBranches.length} branches`
              : gymBranches.find((b) => b.id === activeBranchId)?.name}
            .
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5">
            <MapPin className="h-3.5 w-3.5 text-[#A8D5C8] shrink-0" />
            <SelectField
              aria-label="Dashboard branch selector"
              value={activeBranchId}
              onChange={(e) => {
                setAuthBranch(e.target.value);
                setActiveBranch(e.target.value);
                setIsRefreshing(true);
                void hydrateFromBackend(e.target.value).finally(() => setIsRefreshing(false));
              }}
              options={[
                { label: `All Branches (${gymBranches.length})`, value: "all" },
                ...gymBranches.map((b) => ({ label: b.name, value: b.id })),
              ]}
              className="w-44 border-white/15 bg-[#0B7168] text-white"
            />
          </div>

          <SelectField
            aria-label="Dashboard date range filter"
            value={dateRange}
            onChange={(e) => {
              setDateRange(e.target.value as DateRangeKey);
              triggerFilterRefresh();
            }}
            options={[
              { label: "Last 7 Days", value: "7d" },
              { label: "This Month (30d)", value: "30d" },
              { label: "Last Quarter (90d)", value: "90d" },
              { label: "Last 6 Months", value: "6m" },
            ]}
            className="w-40 border-white/15 bg-[#0B7168] text-white"
          />

          <Button
            size="sm"
            variant="outline"
            className="border-white/20 bg-[#0B7168] text-white hover:bg-[#064943]"
            onClick={() => {
              exportRowsToCsv(
                "pulsefit-dashboard-summary.csv",
                ["Metric", "Value"],
                [
                  ["Total Members", totalBaseMembers],
                  ["Active Members", activeMembersCount],
                  ["Revenue (INR)", displayedRevenue],
                  ["Pending Payments (INR)", pendingAmount],
                  ["Today's Attendance", todayCheckIns],
                  ["Open Leads", openLeadsCount],
                ]
              );
              toast.success("Dashboard KPI snapshot exported to CSV.");
            }}
          >
            <Download className="h-3.5 w-3.5 text-[#A8D5C8]" />
            Export
          </Button>

          <Link href="/members/new">
            <Button size="sm" className="bg-[#A8D5C8] text-[#064943] hover:bg-[#DCECE5] font-semibold">
              <UserPlus className="h-3.5 w-3.5" />
              Add Member
            </Button>
          </Link>
        </div>
      </div>

      {/* 2. Business Overview — 6 Statistic Cards */}
      {isRefreshing ? (
        <div className="dashboard-kpi-grid grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-28 w-full rounded-xl" />
          ))}
        </div>
      ) : (
        <div className="dashboard-kpi-grid grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          <KpiCard
            title="Total Members"
            value={totalBaseMembers}
            delta={totalBaseMembers > 0 ? `${activeMembersCount} active` : "0"}
            subtitle={activeBranchId === "all" ? `Across ${gymBranches.length} branch(es)` : "Selected branch"}
            icon={Users}
            href="/members"
          />
          <KpiCard
            title="Active Members"
            value={activeMembersCount}
            delta={
              totalBaseMembers > 0
                ? `${Math.round((activeMembersCount / Math.max(1, totalBaseMembers)) * 100)}%`
                : "0%"
            }
            subtitle="Active rate"
            icon={CreditCard}
            accent
            href="/memberships"
          />
          <KpiCard
            title={dateRange === "7d" ? "Weekly Revenue" : "Monthly Revenue"}
            value={formatINR(displayedRevenue, true)}
            delta={
              dateRange === "7d"
                ? "Last 7 days"
                : prevMonthRevenue > 0
                ? `${displayedRevenue >= prevMonthRevenue ? "+" : ""}${(((displayedRevenue - prevMonthRevenue) / prevMonthRevenue) * 100).toFixed(1)}%`
                : "0%"
            }
            subtitle={dateRange === "7d" ? "Collected in the last 7 days" : `vs ${formatINR(prevMonthRevenue, true)} prev`}
            icon={IndianRupee}
            accent
            href="/payments"
          />
          <KpiCard
            title="Pending Payments"
            value={formatINR(pendingAmount)}
            delta={`${pendingCount} dues`}
            deltaType={pendingCount > 0 ? "down" : "neutral"}
            subtitle="Outstanding balance"
            icon={WalletCards}
            href="/invoices"
          />
          <KpiCard
            title="Today's Attendance"
            value={todayCheckIns}
            delta={todayCheckIns > 0 ? "Live" : "0"}
            subtitle="Checked in today"
            icon={ScanLine}
            href="/attendance"
          />
          <KpiCard
            title="New Leads"
            value={openLeadsCount}
            delta={`${scopedLeads.filter((l) => l.stage === "Converted").length} won`}
            subtitle="Active pipeline"
            icon={UserPlus}
            href="/crm"
          />
        </div>
      )}

      {/* 3 & 4. Revenue Analytics + Membership Analytics */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <RevenueAnalyticsCard branchScale={1} />
        <MembershipAnalyticsCard members={scopedMembers} plans={gymPlans} />
      </div>

      {/* 5 & 8. Attendance Analytics + CRM Overview */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <AttendanceAnalyticsCard todayCount={todayCheckIns} branchScale={1} />
        <CrmOverviewCard leads={scopedLeads} />
      </div>

      {/* 9. AI Business Insights */}
      <AiBusinessInsightsCard
        inactiveCount={inactiveCount}
        expiringCount={upcomingRenewals.length}
      />

      {/* 6 & 7. Upcoming Renewals + Recent Transactions Tables */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <RenewalsTableCard
          members={upcomingRenewals}
          plans={gymPlans}
          onRemind={(m) => {
            sendQuickWhatsApp(
              m.fullName,
              m.phone,
              `Hi ${m.fullName}, your ${m.currentPlanName} expires on ${formatDate(m.planEndDate)}. Renew via UPI now!`,
              "Renewal Reminder"
            );
            toast.success(`WhatsApp UPI renewal link sent to ${m.fullName}`);
          }}
        />
        <RecentTransactionsTableCard payments={scopedPayments} />
      </div>

      {/* 10. Recent Activities Timeline + Multi-Branch Capacity Snapshot */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <RecentActivitiesTimeline
          members={scopedMembers}
          payments={scopedPayments}
          attendance={scopedAttendance}
          leads={scopedLeads}
        />

        <Card className="lg:col-span-6">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <div>
              <CardTitle>Branch Performance Snapshot</CardTitle>
              <CardDescription>Active member capacity &amp; monthly revenue target progress</CardDescription>
            </div>
            <Link href="/settings/branches" className="text-xs font-medium text-[#075B55] hover:underline">
              Branches
            </Link>
          </CardHeader>
          <CardContent className="space-y-4 pt-2">
            {gymBranches.map((br) => {
              const util = Math.round((br.activeMembers / br.capacity) * 100);
              return (
                <div
                  key={br.id}
                  onClick={() => {
                    setActiveBranch(br.id);
                    triggerFilterRefresh();
                    toast.info(`Filtered dashboard to ${br.name}`);
                  }}
                  className="rounded-xl border border-[#E4EAE5] p-3.5 transition-colors hover:border-[#075B55]/45 hover:bg-[#EEF2EA]/40 cursor-pointer"
                >
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <Building2 className="h-3.5 w-3.5 text-[#075B55]" />
                      <span className="font-semibold text-[#202C2B]">{br.name}</span>
                      <span className="font-mono text-[10px] text-[#84918D]">{br.code}</span>
                    </div>
                    <span className="font-semibold text-[#202C2B] tabular-nums">
                      Target {formatINR(br.monthlyRevenueTarget, true)}
                    </span>
                  </div>
                  <div className="mt-2 flex items-center justify-between text-[11px] text-[#84918D]">
                    <span>Manager: {br.managerName}</span>
                    <span className="tabular-nums">
                      {br.activeMembers}/{br.capacity} members ({util}%)
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#EEF2EA]">
                    <div className="h-full rounded-full bg-[#075B55]" style={{ width: `${util}%` }} />
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
