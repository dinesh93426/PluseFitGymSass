"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeftRight,
  Award,
  PauseCircle,
  PlayCircle,
  Plus,
  RefreshCw,
} from "lucide-react";
import {
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { PageHeader } from "@/components/shared/page-header";
import { ChartCard } from "@/components/shared/chart-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { MembershipStats } from "@/components/memberships/membership-stats";
import { MembershipPlanCard } from "@/components/memberships/membership-plan-card";
import { MembershipPlanForm } from "@/components/memberships/membership-plan-form";
import { MembershipFilters, MembershipFilterState } from "@/components/memberships/membership-filters";
import { MembershipTable } from "@/components/memberships/membership-table";
import { ExpiryTimeline } from "@/components/memberships/expiry-timeline";
import { RenewalWizard } from "@/components/memberships/renewal-wizard";
import {
  FreezeMembershipDialog,
  TransferMembershipDialog,
} from "@/components/memberships/freeze-transfer-dialogs";
import { MembershipAnalytics } from "@/components/memberships/membership-analytics";
import { MembershipBadge } from "@/components/members/membership-badge";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { mapPlan } from "@/lib/backend-mappers";
import {
  MembershipPlanWritePayload,
  membershipsService,
} from "@/services/memberships.service";
import { Member, MembershipPlan } from "@/types/gym";
import { formatDate, formatINR } from "@/lib/format";
import { toast } from "sonner";

const STATUS_PIE_COLORS = ["#27845C", "#D4A72C", "#D96C6C", "#6D9FC4", "#84918D"];
const API_DURATION_UNITS: Record<
  NonNullable<MembershipPlan["durationUnit"]>,
  NonNullable<MembershipPlanWritePayload["durationUnit"]>
> = {
  days: "DAYS",
  months: "MONTHS",
  years: "YEARS",
};

function toMembershipPlanPayload(
  plan: Pick<
    MembershipPlan,
    | "name"
    | "code"
    | "description"
    | "category"
    | "durationMonths"
    | "durationValue"
    | "durationUnit"
    | "priceInr"
    | "originalPriceInr"
    | "discountInr"
    | "gstPct"
    | "setupFeeInr"
    | "freezeLimitDays"
    | "maxAttendancePerDay"
    | "allowedBranchIds"
    | "ptSessionsIncluded"
    | "personalTrainingAccess"
    | "groupClassAccess"
    | "lockerAccess"
    | "freezeAvailable"
    | "transferAvailable"
    | "accessScope"
    | "isActive"
  >
): MembershipPlanWritePayload {
  return {
    code: plan.code,
    name: plan.name,
    description: plan.description,
    category: plan.category,
    durationValue: plan.durationValue ?? plan.durationMonths,
    durationUnit: API_DURATION_UNITS[plan.durationUnit ?? "months"],
    basePriceInr: plan.originalPriceInr ?? plan.priceInr,
    registrationFeeInr: plan.setupFeeInr,
    discountInr: plan.discountInr ?? 0,
    taxPct: plan.gstPct,
    maxAttendancePerDay: plan.maxAttendancePerDay ?? 2,
    freezeLimitDays: plan.freezeLimitDays,
    allowedBranchIds: plan.allowedBranchIds ?? [],
    accessScope: plan.accessScope,
    personalTrainingAccess: plan.personalTrainingAccess ?? false,
    ptSessionsIncluded: plan.ptSessionsIncluded,
    groupClassAccess: plan.groupClassAccess ?? true,
    lockerAccess: plan.lockerAccess ?? false,
    freezeAvailable: plan.freezeAvailable ?? false,
    transferAvailable: plan.transferAvailable ?? false,
    isActive: plan.isActive,
  };
}

export default function MembershipsPage() {
  const { activeGymId, gymBranches, filterByScope, getBranchName } = useTenantContext();
  const members = useGymStore((s) => s.members);
  const plans = useGymStore((s) => s.plans);
  const freezeHistory = useGymStore((s) => s.freezeHistory);
  const transferHistory = useGymStore((s) => s.transferHistory);

  const addPlan = useGymStore((s) => s.addPlan);
  const updatePlan = useGymStore((s) => s.updatePlan);
  const deletePlan = useGymStore((s) => s.deletePlan);
  const resumeMembership = useGymStore((s) => s.resumeMembership);
  const sendQuickWhatsApp = useGymStore((s) => s.sendQuickWhatsApp);

  const [activeTab, setActiveTab] = useState("overview");
  const [planFormOpen, setPlanFormOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<MembershipPlan | null>(null);
  const [deletePlanTarget, setDeletePlanTarget] = useState<MembershipPlan | null>(null);
  const [subscribersPlan, setSubscribersPlan] = useState<MembershipPlan | null>(null);
  const [isPlanSubmitting, setIsPlanSubmitting] = useState(false);
  const [busyPlanId, setBusyPlanId] = useState<string | null>(null);
  const [isDeletingPlan, setIsDeletingPlan] = useState(false);

  const [msFilters, setMsFilters] = useState<MembershipFilterState>({
    query: "",
    status: "all",
    planId: "all",
    paymentStatus: "all",
  });

  const [renewalSeedMemberId, setRenewalSeedMemberId] = useState<string | undefined>(undefined);
  const [freezeTarget, setFreezeTarget] = useState<Member | null>(null);
  const [transferTarget, setTransferTarget] = useState<Member | null>(null);
  const [freezePickerMemberId, setFreezePickerMemberId] = useState("");
  const [transferPickerMemberId, setTransferPickerMemberId] = useState("");

  const scopedMembers = useMemo(() => filterByScope(members), [filterByScope, members]);
  const gymPlans = useMemo(() => plans.filter((p) => p.gymId === activeGymId), [plans, activeGymId]);
  const gymFreezeHistory = useMemo(
    () => freezeHistory.filter((f) => f.gymId === activeGymId),
    [freezeHistory, activeGymId]
  );
  const gymTransferHistory = useMemo(
    () => transferHistory.filter((t) => t.gymId === activeGymId),
    [transferHistory, activeGymId]
  );

  const membershipGrowthData = useMemo(() => {
    const now = new Date();
    const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    const currentMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const months = Array.from({ length: 6 }, (_, index) => {
      const month = new Date(currentMonth);
      month.setUTCMonth(month.getUTCMonth() - 5 + index);
      return month;
    });

    return months.map((month) => {
      const nextMonth = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 1));
      const endOfMonth = nextMonth.getTime() - 1;
      const asOf = Math.min(endOfMonth, today);
      let active = 0;
      let newJoins = 0;
      let churned = 0;

      scopedMembers.forEach((member) => {
        const joinedAt = new Date(`${member.joinDate}T00:00:00.000Z`).getTime();
        if (joinedAt >= month.getTime() && joinedAt < nextMonth.getTime() && joinedAt <= today) {
          newJoins += 1;
        }

        const history = member.membershipHistory ?? [];
        const activeAtPeriodEnd = history.some((membership) => {
          const start = new Date(`${membership.startDate}T00:00:00.000Z`).getTime();
          const end = new Date(`${membership.endDate}T23:59:59.999Z`).getTime();
          return Number.isFinite(start) && Number.isFinite(end) && start <= asOf && end >= asOf;
        });
        if (activeAtPeriodEnd) active += 1;

        const endedDuringPeriod = history.some((membership) => {
          const end = new Date(`${membership.endDate}T00:00:00.000Z`).getTime();
          return Number.isFinite(end) && end >= month.getTime() && end < nextMonth.getTime() && end <= today;
        });
        if (endedDuringPeriod && !activeAtPeriodEnd) churned += 1;
      });

      return {
        month: new Intl.DateTimeFormat("en", { month: "short", timeZone: "UTC" }).format(month),
        active,
        newJoins,
        churned,
      };
    });
  }, [scopedMembers]);

  const filteredMemberships = useMemo(() => {
    const q = msFilters.query.trim().toLowerCase();
    return scopedMembers.filter((m) => {
      if (msFilters.status !== "all" && m.status !== msFilters.status) return false;
      if (msFilters.planId !== "all" && m.currentPlanId !== msFilters.planId) return false;
      const paySt = m.pendingDue > 0 ? "Pending" : (m.paymentStatus ?? "Paid");
      if (msFilters.paymentStatus !== "all" && paySt !== msFilters.paymentStatus) return false;
      if (q) {
        const msCode = `ms-${m.memberCode.split("-")[1] ?? m.memberCode}`.toLowerCase();
        if (
          !m.fullName.toLowerCase().includes(q) &&
          !m.memberCode.toLowerCase().includes(q) &&
          !msCode.includes(q) &&
          !m.currentPlanName.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [scopedMembers, msFilters]);

  const statusDistribution = useMemo(() => {
    const statuses = ["Active", "Expiring Soon", "Expired", "Frozen", "Suspended"] as const;
    return statuses
      .map((s) => ({
        name: s,
        value: scopedMembers.filter((m) => m.status === s).length,
      }))
      .filter((x) => x.value > 0);
  }, [scopedMembers]);

  const upcomingExpirations = useMemo(
    () =>
      scopedMembers
        .filter((m) => m.status === "Expiring Soon" || m.status === "Expired")
        .slice(0, 5),
    [scopedMembers]
  );

  const frozenMembers = useMemo(
    () => scopedMembers.filter((m) => m.status === "Frozen"),
    [scopedMembers]
  );

  const openRenewWizard = (member?: Member) => {
    setRenewalSeedMemberId(member?.id);
    setActiveTab("renewals");
  };

  const saveMembershipPlan = async (
    data: Omit<MembershipPlan, "id" | "gymId" | "activeSubscribers">
  ) => {
    setIsPlanSubmitting(true);
    try {
      const payload = toMembershipPlanPayload(data);
      if (editingPlan) {
        const updated = await membershipsService.updatePlan(editingPlan.id, payload);
        updatePlan(editingPlan.id, mapPlan(updated, activeGymId));
        toast.success(`Updated plan "${data.name}"`);
      } else {
        const created = await membershipsService.createPlan(payload);
        addPlan(mapPlan(created, activeGymId));
        toast.success(`Created plan "${data.name}"`);
      }
      setPlanFormOpen(false);
      setEditingPlan(null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save membership plan.");
    } finally {
      setIsPlanSubmitting(false);
    }
  };

  const duplicateMembershipPlan = async (plan: MembershipPlan) => {
    setBusyPlanId(plan.id);
    try {
      const codeSuffix = Date.now().toString(36).slice(-6).toUpperCase();
      const payload = toMembershipPlanPayload({
        ...plan,
        name: `${plan.name} (Copy)`,
        code: `${plan.code.slice(0, 20)}-C-${codeSuffix}`,
      });
      const created = await membershipsService.createPlan(payload);
      addPlan(mapPlan(created, activeGymId));
      toast.success(`Duplicated plan "${plan.name}"`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not duplicate membership plan.");
    } finally {
      setBusyPlanId(null);
    }
  };

  const toggleMembershipPlan = async (plan: MembershipPlan) => {
    setBusyPlanId(plan.id);
    try {
      const updated = await membershipsService.updatePlan(plan.id, {
        isActive: !plan.isActive,
      });
      updatePlan(plan.id, mapPlan(updated, activeGymId));
      toast.success(`${plan.name} ${plan.isActive ? "deactivated" : "activated"}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update membership plan.");
    } finally {
      setBusyPlanId(null);
    }
  };

  const removeMembershipPlan = async () => {
    if (!deletePlanTarget) return;
    setIsDeletingPlan(true);
    try {
      await membershipsService.deletePlan(deletePlanTarget.id);
      deletePlan(deletePlanTarget.id);
      toast.success(`Deleted plan "${deletePlanTarget.name}"`);
      setDeletePlanTarget(null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not delete membership plan.");
    } finally {
      setIsDeletingPlan(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Membership Management"
        description="Manage subscription plans, active memberships, expirations, renewals, freezes, transfers & analytics."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" onClick={() => openRenewWizard()}>
              <RefreshCw className="h-4 w-4" />
              Renew Membership
            </Button>
            <Button
              onClick={() => {
                setEditingPlan(null);
                setPlanFormOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              Create Plan
            </Button>
          </div>
        }
      />

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="w-full justify-start overflow-x-auto">
          <TabsTrigger value="overview">Dashboard</TabsTrigger>
          <TabsTrigger value="plans">Plans ({gymPlans.length})</TabsTrigger>
          <TabsTrigger value="active">Active &amp; All ({scopedMembers.length})</TabsTrigger>
          <TabsTrigger value="expiry">Expiry Management</TabsTrigger>
          <TabsTrigger value="renewals">Renewal Workflow</TabsTrigger>
          <TabsTrigger value="freeze-transfer">Freeze &amp; Transfer</TabsTrigger>
          <TabsTrigger value="analytics">Analytics</TabsTrigger>
        </TabsList>

        {/* MODULE 1: MEMBERSHIP DASHBOARD */}
        <TabsContent value="overview" className="space-y-6">
          <MembershipStats members={scopedMembers} />

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <ChartCard
              title="Membership Growth Trend"
              description="Recorded member joins, valid memberships, and expirations for the past 6 months"
              className="lg:col-span-7"
            >
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={membershipGrowthData}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EEF2EA" />
                    <XAxis dataKey="month" tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} width={38} />
                    <Tooltip />
                    <Line type="monotone" dataKey="active" name="Active" stroke="#075B55" strokeWidth={2.5} dot={{ r: 3 }} />
                    <Line type="monotone" dataKey="newJoins" name="New Joins" stroke="#27845C" strokeWidth={2} dot={{ r: 3 }} />
                    <Line type="monotone" dataKey="churned" name="Churned" stroke="#D96C6C" strokeWidth={2} dot={{ r: 3 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </ChartCard>

            <ChartCard
              title="Membership Status Distribution"
              description="Current breakdown across member lifecycle states"
              className="lg:col-span-5"
            >
              <div className="grid grid-cols-1 items-center gap-3 sm:grid-cols-12">
                <div className="h-52 sm:col-span-7">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={statusDistribution}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={48}
                        outerRadius={76}
                        paddingAngle={3}
                      >
                        {statusDistribution.map((_, i) => (
                          <Cell key={i} fill={STATUS_PIE_COLORS[i % STATUS_PIE_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="space-y-2 sm:col-span-5">
                  {statusDistribution.map((item, i) => (
                    <div key={item.name} className="flex items-center gap-2 text-xs">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: STATUS_PIE_COLORS[i % STATUS_PIE_COLORS.length] }}
                      />
                      <span className="truncate text-[#84918D]">{item.name}</span>
                      <span className="ml-auto font-semibold tabular-nums">{item.value}</span>
                    </div>
                  ))}
                </div>
              </div>
            </ChartCard>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Popular Plans */}
            <Card className="lg:col-span-4">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Award className="h-4 w-4 text-[#075B55]" />
                  Popular Plans
                </CardTitle>
                <CardDescription>Top revenue-generating tiers</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {gymPlans.slice(0, 5).map((p) => (
                  <div key={p.id} className="flex items-center justify-between rounded-lg border border-[#E4EAE5] p-2.5 text-xs">
                    <div>
                      <p className="font-semibold text-[#202C2B]">{p.name}</p>
                      <p className="text-[#84918D]">{p.activeSubscribers} active subscribers</p>
                    </div>
                    <span className="font-mono font-semibold text-[#075B55] tabular-nums">
                      {formatINR(p.priceInr)}
                    </span>
                  </div>
                ))}
              </CardContent>
            </Card>

            {/* Upcoming Expirations */}
            <Card className="lg:col-span-4">
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>Upcoming Expirations</CardTitle>
                  <CardDescription>Immediate renewal outreach</CardDescription>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab("expiry")}
                  className="text-xs font-medium text-[#075B55] hover:underline cursor-pointer"
                >
                  See all
                </button>
              </CardHeader>
              <CardContent className="divide-y divide-[#EEF2EA] pt-0">
                {upcomingExpirations.map((m) => (
                  <div key={m.id} className="flex items-center justify-between py-2.5 text-xs">
                    <div className="min-w-0">
                      <Link href={`/memberships/${m.id}`} className="font-semibold text-[#202C2B] hover:text-[#075B55]">
                        {m.fullName}
                      </Link>
                      <p className="text-[#84918D] truncate">
                        {m.currentPlanName} · {formatDate(m.planEndDate)}
                      </p>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => openRenewWizard(m)}>
                      Renew
                    </Button>
                  </div>
                ))}
              </CardContent>
            </Card>

            {/* Recent Membership Activities */}
            <Card className="lg:col-span-4">
              <CardHeader>
                <CardTitle>Recent Membership Activities</CardTitle>
                <CardDescription>Renewals, freezes &amp; branch transfers</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5 text-xs">
                {gymFreezeHistory.slice(0, 2).map((f) => (
                  <div key={f.id} className="rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-2.5">
                    <div className="flex justify-between font-semibold">
                      <span>{f.memberName} · Freeze ({f.days}d)</span>
                      <StatusBadge status={f.status} />
                    </div>
                    <p className="mt-1 text-[#84918D]">{f.reason}</p>
                  </div>
                ))}
                {gymTransferHistory.slice(0, 2).map((t) => (
                  <div key={t.id} className="rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-2.5">
                    <div className="flex justify-between font-semibold">
                      <span>{t.memberName} · Transfer</span>
                      <StatusBadge status={t.status} />
                    </div>
                    <p className="mt-1 text-[#84918D]">
                      {getBranchName(t.fromBranchId)} → {getBranchName(t.toBranchId)}
                    </p>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* MODULE 2: MEMBERSHIP PLANS */}
        <TabsContent value="plans">
          {gymPlans.length === 0 ? (
            <Card>
              <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
                <p className="text-sm font-medium text-[#202C2B]">No membership plans yet</p>
                <p className="text-xs text-[#84918D]">Create a plan to make it available for your members.</p>
                <Button
                  onClick={() => {
                    setEditingPlan(null);
                    setPlanFormOpen(true);
                  }}
                >
                  <Plus className="h-4 w-4" />
                  Create Plan
                </Button>
              </CardContent>
            </Card>
          ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {gymPlans.map((plan) => (
              <MembershipPlanCard
                key={plan.id}
                plan={plan}
                isBusy={busyPlanId === plan.id}
                onEdit={(p) => {
                  setEditingPlan(p);
                  setPlanFormOpen(true);
                }}
                onDuplicate={(p) => void duplicateMembershipPlan(p)}
                onToggleActive={(p) => void toggleMembershipPlan(p)}
                onDelete={(p) => setDeletePlanTarget(p)}
                onViewSubscribers={(p) => setSubscribersPlan(p)}
              />
            ))}
          </div>
          )}
        </TabsContent>

        {/* MODULE 3: ACTIVE & ALL MEMBERSHIPS */}
        <TabsContent value="active" className="space-y-4">
          <MembershipFilters filters={msFilters} onChange={setMsFilters} plans={gymPlans} />
          <MembershipTable
            members={filteredMemberships}
            plans={gymPlans}
            onRenew={(m) => openRenewWizard(m)}
            onFreeze={(m) => setFreezeTarget(m)}
            onTransfer={(m) => setTransferTarget(m)}
          />
        </TabsContent>

        {/* MODULE 4: EXPIRY MANAGEMENT */}
        <TabsContent value="expiry">
          <ExpiryTimeline
            members={scopedMembers}
            getBranchName={getBranchName}
            onRenew={(m) => openRenewWizard(m)}
            onSendReminder={(m) => {
              sendQuickWhatsApp(
                m.fullName,
                m.phone,
                `Hi ${m.fullName}, your ${m.currentPlanName} expires on ${formatDate(m.planEndDate)}. Renew via UPI now!`,
                "Expiry Reminder"
              );
              toast.success(`Simulated WhatsApp reminder sent to ${m.fullName}`);
            }}
          />
        </TabsContent>

        {/* MODULE 5: RENEWAL WIZARD */}
        <TabsContent value="renewals">
          <RenewalWizard
            key={renewalSeedMemberId ?? "default"}
            members={scopedMembers}
            plans={gymPlans}
            initialMemberId={renewalSeedMemberId}
            onCompleted={() => setActiveTab("active")}
          />
        </TabsContent>

        {/* MODULE 6 & 7: FREEZE & TRANSFER MANAGEMENT */}
        <TabsContent value="freeze-transfer" className="space-y-6">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Freeze Panel */}
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <CardTitle className="flex items-center gap-2">
                      <PauseCircle className="h-4 w-4 text-[#6D9FC4]" />
                      Freeze Management
                    </CardTitle>
                    <CardDescription>Freeze active memberships or resume frozen accounts</CardDescription>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex gap-2">
                  <SelectField
                    aria-label="Select member to freeze"
                    value={freezePickerMemberId || scopedMembers[0]?.id || ""}
                    onChange={(e) => setFreezePickerMemberId(e.target.value)}
                    options={scopedMembers
                      .filter((m) => m.status !== "Frozen")
                      .map((m) => ({
                        label: `${m.fullName} (${m.currentPlanName})`,
                        value: m.id,
                      }))}
                    className="flex-1"
                  />
                  <Button
                    onClick={() => {
                      const target = scopedMembers.find(
                        (m) => m.id === (freezePickerMemberId || scopedMembers.find((x) => x.status !== "Frozen")?.id)
                      );
                      if (target) setFreezeTarget(target);
                    }}
                  >
                    Freeze
                  </Button>
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#84918D]">
                    Currently Frozen ({frozenMembers.length})
                  </p>
                  {frozenMembers.length === 0 ? (
                    <p className="text-xs text-[#84918D]">No frozen memberships right now.</p>
                  ) : (
                    frozenMembers.map((m) => (
                      <div key={m.id} className="flex items-center justify-between rounded-lg border border-[#E4EAE5] p-3 text-xs">
                        <div>
                          <p className="font-semibold text-[#202C2B]">{m.fullName} ({m.memberCode})</p>
                          <p className="text-[#84918D]">Revised Expiry: {formatDate(m.planEndDate)}</p>
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            resumeMembership(m.id);
                            toast.success(`Resumed ${m.fullName}'s membership`);
                          }}
                        >
                          <PlayCircle className="h-3.5 w-3.5 text-[#27845C]" />
                          Resume
                        </Button>
                      </div>
                    ))
                  )}
                </div>

                <div className="space-y-2 pt-2 border-t border-[#E4EAE5]">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#84918D]">
                    Freeze History
                  </p>
                  {gymFreezeHistory.map((f) => (
                    <div key={f.id} className="rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-3 text-xs space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold">{f.memberName} · {f.days} days</span>
                        <StatusBadge status={f.status} />
                      </div>
                      <p className="text-[#84918D]">
                        {formatDate(f.startDate)} → {formatDate(f.endDate)} · Revised Expiry:{" "}
                        <strong>{formatDate(f.revisedExpiry)}</strong>
                      </p>
                      <p className="text-[#84918D]">Reason: {f.reason}</p>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            {/* Transfer Panel */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <ArrowLeftRight className="h-4 w-4 text-[#075B55]" />
                  Branch Transfer Management
                </CardTitle>
                <CardDescription>Transfer active members across gym branches while preserving history</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex gap-2">
                  <SelectField
                    aria-label="Select member to transfer"
                    value={transferPickerMemberId || scopedMembers[0]?.id || ""}
                    onChange={(e) => setTransferPickerMemberId(e.target.value)}
                    options={scopedMembers.map((m) => ({
                      label: `${m.fullName} — ${getBranchName(m.branchId)}`,
                      value: m.id,
                    }))}
                    className="flex-1"
                  />
                  <Button
                    onClick={() => {
                      const target = scopedMembers.find(
                        (m) => m.id === (transferPickerMemberId || scopedMembers[0]?.id)
                      );
                      if (target) setTransferTarget(target);
                    }}
                  >
                    Transfer
                  </Button>
                </div>

                <div className="space-y-2 pt-2 border-t border-[#E4EAE5]">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#84918D]">
                    Transfer History ({gymTransferHistory.length})
                  </p>
                  {gymTransferHistory.length === 0 ? (
                    <p className="text-xs text-[#84918D]">No branch transfers logged.</p>
                  ) : (
                    gymTransferHistory.map((t) => (
                      <div key={t.id} className="rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-3 text-xs space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-[#202C2B]">{t.memberName} ({t.memberCode})</span>
                          <StatusBadge status={t.status} />
                        </div>
                        <p className="text-[#075B55] font-medium">
                          {getBranchName(t.fromBranchId)} → {getBranchName(t.toBranchId)}
                        </p>
                        <p className="text-[#84918D]">
                          {formatDate(t.transferDate)} · {t.reason}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* MODULE 8: ANALYTICS */}
        <TabsContent value="analytics">
          <MembershipAnalytics plans={gymPlans} members={scopedMembers} />
        </TabsContent>
      </Tabs>

      {/* Create / Edit Plan Dialog */}
      <Dialog open={planFormOpen} onOpenChange={setPlanFormOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editingPlan ? `Edit Plan — ${editingPlan.name}` : "Create Membership Plan"}</DialogTitle>
            <DialogDescription>
              Configure pricing, discounts, GST, branch scope, and member permissions.
            </DialogDescription>
          </DialogHeader>
          <MembershipPlanForm
            key={editingPlan?.id ?? "new-plan"}
            initialPlan={editingPlan}
            branches={gymBranches}
            onCancel={() => setPlanFormOpen(false)}
            onSubmitValues={saveMembershipPlan}
            isSubmitting={isPlanSubmitting}
          />
        </DialogContent>
      </Dialog>

      {/* Delete Plan Confirmation */}
      <Dialog open={!!deletePlanTarget} onOpenChange={(o) => !o && setDeletePlanTarget(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete Membership Plan?</DialogTitle>
            <DialogDescription>
              Are you sure you want to remove <strong>{deletePlanTarget?.name}</strong>? Existing subscribers retain their historical records.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDeletePlanTarget(null)} disabled={isDeletingPlan}>Cancel</Button>
            <Button
              variant="destructive"
              onClick={() => void removeMembershipPlan()}
              disabled={isDeletingPlan}
            >
              {isDeletingPlan ? "Deleting…" : "Delete Plan"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* View Plan Subscribers Modal */}
      <Dialog open={!!subscribersPlan} onOpenChange={(o) => !o && setSubscribersPlan(null)}>
        <DialogContent className="max-w-lg">
          {subscribersPlan && (
            <>
              <DialogHeader>
                <DialogTitle>Subscribers — {subscribersPlan.name}</DialogTitle>
                <DialogDescription>
                  {subscribersPlan.activeSubscribers} total subscribers across gym · Showing active roster matches
                </DialogDescription>
              </DialogHeader>
              <div className="max-h-80 space-y-2 overflow-y-auto">
                {scopedMembers.filter((m) => m.currentPlanId === subscribersPlan.id).length === 0 ? (
                  <p className="py-6 text-center text-xs text-[#84918D]">No visible members in this branch on this plan.</p>
                ) : (
                  scopedMembers
                    .filter((m) => m.currentPlanId === subscribersPlan.id)
                    .map((m) => (
                      <Link
                        key={m.id}
                        href={`/memberships/${m.id}`}
                        className="flex items-center justify-between rounded-lg border border-[#E4EAE5] p-3 text-xs hover:border-[#075B55]"
                      >
                        <div>
                          <p className="font-semibold text-[#202C2B]">{m.fullName}</p>
                          <p className="font-mono text-[#84918D]">
                            {m.memberCode} · Ends {formatDate(m.planEndDate)}
                          </p>
                        </div>
                        <MembershipBadge status={m.status} />
                      </Link>
                    ))
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Freeze & Transfer Dialogs */}
      <FreezeMembershipDialog
        key={`frz-${freezeTarget?.id ?? "none"}`}
        open={!!freezeTarget}
        onOpenChange={(o) => !o && setFreezeTarget(null)}
        member={freezeTarget}
        plan={gymPlans.find((p) => p.id === freezeTarget?.currentPlanId)}
      />

      <TransferMembershipDialog
        key={`trf-${transferTarget?.id ?? "none"}`}
        open={!!transferTarget}
        onOpenChange={(o) => !o && setTransferTarget(null)}
        member={transferTarget}
        branches={gymBranches}
      />
    </div>
  );
}
