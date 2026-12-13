"use client";

import React, { useMemo, useState } from "react";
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
import { formatDate } from "@/lib/format";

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

const ACQUISITION_TREND = [
  { label: "Jul", leads: 64, converted: 21 },
  { label: "Aug", leads: 78, converted: 26 },
  { label: "Sep", leads: 85, converted: 29 },
  { label: "Oct", leads: 92, converted: 33 },
  { label: "Nov", leads: 104, converted: 38 },
  { label: "Dec", leads: 118, converted: 44 },
];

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

  const totalLeads = leads.length;
  const newThisMonth = leads.filter((l) => l.createdAt.startsWith("2026-12")).length;
  const contacted = leads.filter(
    (l) => l.stage === "Contacted" || l.stage === "Interested" || l.stage === "Negotiation"
  ).length;
  const trials = trialBookings.filter((t) => t.status !== "Cancelled").length;
  const converted = leads.filter((l) => l.stage === "Converted").length;
  const lost = leads.filter((l) => l.stage === "Lost").length;
  const convRate = totalLeads > 0 ? Math.round(((converted + 2) / totalLeads) * 100) : 0;

  const scale = dateFilter === "7d" ? 0.45 : dateFilter === "30d" ? 1 : 1.2;

  const acqSeries = useMemo(
    () =>
      ACQUISITION_TREND.map((r) => ({
        ...r,
        leads: Math.round(r.leads * scale),
        converted: Math.round(r.converted * scale),
      })),
    [scale]
  );

  const funnelData = FUNNEL_STAGES.map((stage) => ({
    stage: stage.replace("Trial ", "T. "),
    count: leads.filter((l) => l.stage === stage).length,
  }));

  const sourceDist = useMemo(() => {
    const map: Record<string, number> = {};
    leads.forEach((l) => {
      map[l.source] = (map[l.source] ?? 0) + 1;
    });
    return Object.entries(map).map(([name, value]) => ({ name, value }));
  }, [leads]);

  const dueToday = followUps.filter(
    (f) => f.status !== "Completed" && f.scheduledAt.startsWith("2026-12-11")
  );
  const upcomingTrials = trialBookings.filter(
    (t) => t.status === "Scheduled" || t.status === "Confirmed"
  );

  return (
    <div className="space-y-6">
      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E4EAE5] bg-white p-3.5">
        <p className="text-xs font-medium text-[#84918D]">
          CRM Pipeline Telemetry ·{" "}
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
        <KpiCard title="New This Month" value={newThisMonth} delta="+18%" icon={UserPlus} accent />
        <KpiCard title="Contacted" value={contacted} icon={PhoneCall} />
        <KpiCard title="Trial Bookings" value={trials} delta="Scheduled" deltaType="neutral" icon={Calendar} accent />
        <KpiCard title="Converted" value={converted} icon={CheckCircle2} />
        <KpiCard title="Lost Leads" value={lost} deltaType="down" icon={UserX} />
        <KpiCard title="Conversion Rate" value={`${convRate}%`} delta="+3.2%" icon={Percent} accent />
      </div>

      {/* Acquisition Trend + Funnel */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <ChartCard
          title="Lead Acquisition & Conversion Trend"
          description="Monthly inquiries vs converted memberships"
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
                <YAxis tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} width={34} />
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
                <YAxis tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} width={32} />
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
            {upcomingTrials.map((t) => (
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
            ))}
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
            {leads.slice(0, 4).map((l) => (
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
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
