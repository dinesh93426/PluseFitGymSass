"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Calendar,
  CheckCircle2,
  Kanban,
  Percent,
  PhoneCall,
  Sparkles,
  UserPlus,
  UserX,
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
import { SelectField } from "@/components/ui/select";
import { Branch, Lead, LeadFollowUp, LeadStage, TrialBooking } from "@/types/gym";
import { formatDate, getLocalYmd } from "@/lib/format";
import { crmService } from "@/services/crm.service";
import { useAuthStore } from "@/store/useAuthStore";

const SOURCE_COLORS = ["#075B55", "#202C2B", "#27845C", "#6D9FC4", "#D4A72C", "#84918D"];
const FUNNEL_STAGES: LeadStage[] = [
  "New",
  "Contacted",
  "Interested",
  "Trial Scheduled",
  "Trial Completed",
  "Negotiation",
  "Converted",
];

interface LiveCrmDashboardPayload {
  totalLeads?: number;
  newLeadsToday?: number;
  leadsThisMonth?: number;
  newLeadsMomPct?: number | null;
  convertedLeads?: number;
  lostLeads?: number;
  trialBookingsCount?: number;
  conversionRatePct?: number;
  leadsByStatus?: { status: string; count: number }[];
  leadsBySource?: { source: string; count: number }[];
  monthlyTrend?: { monthKey: string; label: string; leads: number; converted: number }[];
  upcomingTrials?: {
    id: string;
    leadId: string;
    leadName: string;
    trialDate: string;
    trialTime: string;
    trainerName: string;
    status: string;
  }[];
  dueFollowUpsToday?: {
    id: string;
    leadId: string;
    leadName: string;
    type: string;
    assignedTo: string;
    scheduledAt: string;
  }[];
  recentLeads?: {
    id: string;
    fullName: string;
    source: string;
    interestPlan: string;
    stage: string;
  }[];
}

function mapStageLabel(raw: string): LeadStage {
  switch (raw.toUpperCase()) {
    case "CONTACTED":
      return "Contacted";
    case "INTERESTED":
      return "Interested";
    case "TRIAL_SCHEDULED":
      return "Trial Scheduled";
    case "TRIAL_COMPLETED":
      return "Trial Completed";
    case "NEGOTIATION":
      return "Negotiation";
    case "CONVERTED":
      return "Converted";
    case "LOST":
      return "Lost";
    default:
      return "New";
  }
}

function mapSourceLabel(raw: string): string {
  switch (raw.toUpperCase()) {
    case "WALK_IN":
      return "Walk-in";
    case "WHATSAPP":
      return "WhatsApp";
    case "INSTAGRAM":
      return "Instagram";
    case "FACEBOOK":
      return "Facebook";
    case "GOOGLE":
      return "Google";
    case "WEBSITE":
      return "Website";
    case "REFERRAL":
      return "Referral";
    case "ADVERTISEMENT":
      return "Advertisement";
    default:
      return raw;
  }
}

export function CrmDashboardView({
  leads,
  followUps,
  trialBookings,
  branches,
  activeBranchId,
  onBranchChange,
}: {
  leads: Lead[];
  followUps: LeadFollowUp[];
  trialBookings: TrialBooking[];
  branches: Branch[];
  activeBranchId: string;
  onBranchChange: (id: string) => void;
}) {
  const [dateFilter, setDateFilter] = useState<"all" | "7d" | "30d">("30d");
  const [liveDashboard, setLiveDashboard] = useState<LiveCrmDashboardPayload | null>(null);
  const canViewCrmAnalytics = useAuthStore((s) =>
    s.hasAnyPermission("crm.analytics", "analytics.view")
  );
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  const todayYmd = getLocalYmd();
  const currentMonthPrefix = todayYmd.slice(0, 7);
  const cutoffYmd =
    dateFilter === "7d"
      ? getLocalYmd(-6)
      : dateFilter === "30d"
        ? getLocalYmd(-29)
        : "";

  useEffect(() => {
    if (!isAuthenticated || !canViewCrmAnalytics) return;
    let cancelled = false;
    const dateFrom =
      dateFilter === "7d"
        ? new Date(`${getLocalYmd(-6)}T00:00:00.000Z`).toISOString()
        : dateFilter === "30d"
          ? new Date(`${getLocalYmd(-29)}T00:00:00.000Z`).toISOString()
          : undefined;
    const branchId = activeBranchId === "all" ? undefined : activeBranchId;

    void crmService
      .getDashboard({ branchId, dateFrom })
      .then((res) => {
        if (!cancelled && res) {
          setLiveDashboard(res as LiveCrmDashboardPayload);
        }
      })
      .catch(() => {
        if (!cancelled) setLiveDashboard(null);
      });
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, canViewCrmAnalytics, activeBranchId, dateFilter, leads.length]);

  const scopedLeads = useMemo(() => {
    if (!cutoffYmd) return leads;
    return leads.filter((l) => !l.createdAt || l.createdAt >= cutoffYmd);
  }, [leads, cutoffYmd]);

  const scopedTrials = useMemo(() => {
    if (!cutoffYmd) return trialBookings;
    return trialBookings.filter((t) => !t.trialDate || t.trialDate >= cutoffYmd);
  }, [trialBookings, cutoffYmd]);

  const totalLeads = liveDashboard?.totalLeads ?? scopedLeads.length;
  const newThisMonth =
    liveDashboard?.leadsThisMonth ??
    leads.filter((l) => l.createdAt.startsWith(currentMonthPrefix)).length;
  const contactedFromStore = scopedLeads.filter(
    (l) => l.stage === "Contacted" || l.stage === "Interested" || l.stage === "Negotiation"
  ).length;
  const contacted = liveDashboard?.leadsByStatus
    ? liveDashboard.leadsByStatus
        .filter((s) => ["CONTACTED", "INTERESTED", "NEGOTIATION"].includes(s.status.toUpperCase()))
        .reduce((sum, s) => sum + s.count, 0)
    : contactedFromStore;
  const trials =
    liveDashboard?.trialBookingsCount ??
    scopedTrials.filter((t) => t.status !== "Cancelled").length;
  const converted =
    liveDashboard?.convertedLeads ??
    scopedLeads.filter((l) => l.stage === "Converted").length;
  const lost =
    liveDashboard?.lostLeads ??
    scopedLeads.filter((l) => l.stage === "Lost").length;
  const convRate =
    liveDashboard?.conversionRatePct !== undefined
      ? Math.round(liveDashboard.conversionRatePct)
      : totalLeads > 0
        ? Math.round((converted / totalLeads) * 100)
        : 0;

  const newLeadsDelta =
    liveDashboard?.newLeadsMomPct !== null && liveDashboard?.newLeadsMomPct !== undefined
      ? `${liveDashboard.newLeadsMomPct >= 0 ? "+" : ""}${liveDashboard.newLeadsMomPct}%`
      : undefined;

  const acqSeries = useMemo(() => {
    if (liveDashboard?.monthlyTrend && liveDashboard.monthlyTrend.length > 0) {
      return liveDashboard.monthlyTrend;
    }
    const now = new Date();
    const buckets = Array.from({ length: 6 }, (_, idx) => {
      const d = new Date(now.getFullYear(), now.getMonth() - 5 + idx, 1);
      const y = d.getFullYear();
      const m = d.getMonth() + 1;
      return {
        monthKey: `${y}-${String(m).padStart(2, "0")}`,
        label: d.toLocaleDateString("en", { month: "short" }),
        leads: 0,
        converted: 0,
      };
    });
    const map = new Map(buckets.map((b) => [b.monthKey, b]));
    leads.forEach((l) => {
      const key = l.createdAt?.slice(0, 7);
      const b = key ? map.get(key) : undefined;
      if (!b) return;
      b.leads += 1;
      if (l.stage === "Converted") b.converted += 1;
    });
    return buckets;
  }, [liveDashboard?.monthlyTrend, leads]);

  const funnelData = useMemo(() => {
    if (liveDashboard?.leadsByStatus) {
      const countMap = new Map<LeadStage, number>();
      liveDashboard.leadsByStatus.forEach((row) => {
        const st = mapStageLabel(row.status);
        countMap.set(st, (countMap.get(st) ?? 0) + row.count);
      });
      return FUNNEL_STAGES.map((stage) => ({
        stage: stage.replace("Trial ", "T. "),
        count: countMap.get(stage) ?? 0,
      }));
    }
    return FUNNEL_STAGES.map((stage) => ({
      stage: stage.replace("Trial ", "T. "),
      count: scopedLeads.filter((l) => l.stage === stage).length,
    }));
  }, [liveDashboard?.leadsByStatus, scopedLeads]);

  const sourceDist = useMemo(() => {
    if (liveDashboard?.leadsBySource) {
      return liveDashboard.leadsBySource.map((row) => ({
        name: mapSourceLabel(row.source),
        value: row.count,
      }));
    }
    const map: Record<string, number> = {};
    scopedLeads.forEach((l) => {
      map[l.source] = (map[l.source] ?? 0) + 1;
    });
    return Object.entries(map).map(([name, value]) => ({ name, value }));
  }, [liveDashboard?.leadsBySource, scopedLeads]);

  const dueToday = useMemo(() => {
    if (liveDashboard?.dueFollowUpsToday) {
      return liveDashboard.dueFollowUpsToday.map((f) => ({
        id: f.id,
        leadId: f.leadId,
        leadName: f.leadName,
        type: f.type.replace("_", " "),
        scheduledAt: formatDate(f.scheduledAt.slice(0, 10)),
        assignedTo: f.assignedTo,
      }));
    }
    return followUps.filter(
      (f) => f.status !== "Completed" && f.scheduledAt.startsWith(todayYmd)
    );
  }, [liveDashboard?.dueFollowUpsToday, followUps, todayYmd]);

  const upcomingTrials = useMemo(() => {
    if (liveDashboard?.upcomingTrials) {
      return liveDashboard.upcomingTrials;
    }
    return trialBookings.filter(
      (t) => t.status === "Scheduled" || t.status === "Confirmed"
    );
  }, [liveDashboard?.upcomingTrials, trialBookings]);

  const recentLeadsList = useMemo(() => {
    if (liveDashboard?.recentLeads) {
      return liveDashboard.recentLeads.map((l) => ({
        id: l.id,
        fullName: l.fullName,
        source: mapSourceLabel(l.source),
        interestPlan: l.interestPlan,
        stage: mapStageLabel(l.stage),
      }));
    }
    return scopedLeads.slice(0, 5);
  }, [liveDashboard?.recentLeads, scopedLeads]);

  return (
    <div className="space-y-6">
      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E4EAE5] bg-white p-3.5">
        <p className="text-xs font-medium text-[#84918D]">
          CRM Pipeline Telemetry (Live) ·{" "}
          <strong className="text-[#202C2B]">
            {activeBranchId === "all"
              ? `All Branches (${branches.length})`
              : branches.find((b) => b.id === activeBranchId)?.name}
          </strong>
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <SelectField
            aria-label="CRM branch filter"
            value={activeBranchId}
            onChange={(e) => onBranchChange(e.target.value)}
            options={[
              { label: `All Branches (${branches.length})`, value: "all" },
              ...branches.map((b) => ({ label: b.name, value: b.id })),
            ]}
            className="w-44 h-8 text-xs"
          />
          <SelectField
            aria-label="CRM date filter"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value as "all" | "7d" | "30d")}
            options={[
              { label: "Last 30 Days", value: "30d" },
              { label: "Last 7 Days", value: "7d" },
              { label: "All Time", value: "all" },
            ]}
            className="w-36 h-8 text-xs"
          />
        </div>
      </div>

      {/* 7 KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
        <KpiCard title="Total Leads" value={totalLeads} icon={Kanban} />
        <KpiCard
          title="New This Month"
          value={newThisMonth}
          delta={newLeadsDelta}
          subtitle="current month"
          icon={UserPlus}
          accent
        />
        <KpiCard title="Contacted" value={contacted} icon={PhoneCall} />
        <KpiCard
          title="Trial Bookings"
          value={trials}
          delta={trials > 0 ? "Active" : undefined}
          deltaType="neutral"
          icon={Calendar}
          accent
        />
        <KpiCard title="Converted" value={converted} icon={CheckCircle2} />
        <KpiCard title="Lost Leads" value={lost} deltaType="down" icon={UserX} />
        <KpiCard
          title="Conversion Rate"
          value={`${convRate}%`}
          subtitle={totalLeads > 0 ? `${converted}/${totalLeads} converted` : "no leads yet"}
          icon={Percent}
          accent
        />
      </div>

      {/* Acquisition Trend + Funnel */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <ChartCard
          title="Lead Acquisition & Conversion Trend"
          description="Live 6-month inquiries vs converted memberships"
          className="lg:col-span-7"
        >
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={acqSeries}>
                <defs>
                  <linearGradient id="crmLeadFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#075B55" stopOpacity={0.18} />
                    <stop offset="95%" stopColor="#075B55" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EEF2EA" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} width={34} />
                <Tooltip />
                <Area type="monotone" dataKey="leads" name="Total Leads" stroke="#075B55" strokeWidth={2} fill="url(#crmLeadFill)" />
                <Area type="monotone" dataKey="converted" name="Converted" stroke="#27845C" strokeWidth={2} fill="transparent" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        <ChartCard
          title="Lead Conversion Funnel"
          description="Prospect distribution across active stages"
          className="lg:col-span-5"
        >
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={funnelData}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EEF2EA" />
                <XAxis dataKey="stage" tick={{ fontSize: 10, fill: "#84918D" }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} width={28} />
                <Tooltip />
                <Bar dataKey="count" name="Leads" fill="#202C2B" radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
      </div>

      {/* Source Distribution + Monthly Comparison */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <ChartCard
          title="Lead Source Distribution"
          description="Inquiries broken down by acquisition channel"
          className="lg:col-span-5"
        >
          {sourceDist.length === 0 ? (
            <div className="flex h-48 items-center justify-center text-xs text-[#84918D]">
              No lead source data recorded for this period yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 items-center gap-3 sm:grid-cols-12">
              <div className="h-48 sm:col-span-6">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={sourceDist} dataKey="value" nameKey="name" innerRadius={42} outerRadius={68} paddingAngle={3}>
                      {sourceDist.map((_, idx) => (
                        <Cell key={idx} fill={SOURCE_COLORS[idx % SOURCE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-1.5 sm:col-span-6">
                {sourceDist.map((s, idx) => (
                  <div key={s.name} className="flex items-center gap-2 text-xs">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: SOURCE_COLORS[idx % SOURCE_COLORS.length] }}
                    />
                    <span className="truncate text-[#84918D]">{s.name}</span>
                    <span className="ml-auto font-semibold tabular-nums">{s.value}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </ChartCard>

        <ChartCard
          title="Monthly Conversion Comparison"
          description="Converted members per month vs lead volume"
          className="lg:col-span-7"
        >
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={acqSeries}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EEF2EA" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} width={32} />
                <Tooltip />
                <Bar dataKey="leads" name="Leads" fill="#E4EAE5" radius={[4, 4, 0, 0]} />
                <Bar dataKey="converted" name="Converted" fill="#075B55" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
      </div>

      {/* Due Today + Upcoming Trials + Recent Lead Activities */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Follow-ups Due Today ({dueToday.length})</CardTitle>
            <CardDescription>Scheduled calls &amp; WhatsApp touchpoints</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            {dueToday.length === 0 ? (
              <p className="py-4 text-center text-[#84918D]">No pending follow-ups for today.</p>
            ) : (
              dueToday.map((f) => (
                <Link
                  key={f.id}
                  href={`/crm/${f.leadId}`}
                  className="block rounded-lg border border-[#E4EAE5] p-2.5 hover:border-[#075B55]"
                >
                  <div className="flex items-center justify-between font-semibold">
                    <span>{f.leadName}</span>
                    <StatusBadge status={f.type} />
                  </div>
                  <p className="mt-1 text-[#84918D]">{f.scheduledAt} · {f.assignedTo}</p>
                </Link>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Upcoming Trial Bookings ({upcomingTrials.length})</CardTitle>
            <CardDescription>Confirmed &amp; scheduled club trials</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            {upcomingTrials.length === 0 ? (
              <p className="py-4 text-center text-[#84918D]">No upcoming trials scheduled.</p>
            ) : (
              upcomingTrials.map((t) => (
                <Link
                  key={t.id}
                  href={`/crm/${t.leadId}`}
                  className="block rounded-lg border border-[#E4EAE5] p-2.5 hover:border-[#075B55]"
                >
                  <div className="flex items-center justify-between font-semibold">
                    <span>{t.leadName}</span>
                    <StatusBadge status={t.status} />
                  </div>
                  <p className="mt-1 text-[#84918D]">
                    {formatDate(t.trialDate)} {t.trialTime} · Coach {t.trainerName}
                  </p>
                </Link>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-1.5">
              <Sparkles className="h-4 w-4 text-[#075B55]" />
              Recent Lead Activities
            </CardTitle>
            <CardDescription>Latest inquiries &amp; stage updates</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            {recentLeadsList.length === 0 ? (
              <p className="py-4 text-center text-[#84918D]">No leads captured yet.</p>
            ) : (
              recentLeadsList.map((l) => (
                <Link
                  key={l.id}
                  href={`/crm/${l.id}`}
                  className="flex items-center justify-between rounded-lg border border-[#E4EAE5] p-2.5 hover:border-[#075B55]"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-[#202C2B]">{l.fullName}</p>
                    <p className="truncate text-[#84918D]">{l.source} · {l.interestPlan}</p>
                  </div>
                  <StatusBadge status={l.stage} />
                </Link>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
