"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Calendar, Megaphone, Phone, TrendingDown, Users } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { KpiCard } from "@/components/shared/kpi-card";
import { ChartCard } from "@/components/shared/chart-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { SelectField } from "@/components/ui/select";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { ATTENDANCE_WEEKLY_DATA, PEAK_HOURS_DATA } from "@/data/engagement-fitness-ai";
import { formatDate, formatINR } from "@/lib/format";
import { evaluateLeadConversion } from "./ai-engine";
import { toast } from "sonner";

export function AiLeadIntelligenceView() {
  const { activeGymId, filterByScope } = useTenantContext();
  const leads = useGymStore((s) => s.leads);
  const followUps = useGymStore((s) => s.followUps);
  const trialBookings = useGymStore((s) => s.trialBookings);
  const staff = useGymStore((s) => s.staff);
  const addFollowUp = useGymStore((s) => s.addFollowUp);
  const assignLeadStaff = useGymStore((s) => s.assignLeadStaff);
  const launchCampaign = useGymStore((s) => s.launchCampaign);

  const [bucketFilter, setBucketFilter] = useState("All");

  const openLeads = useMemo(
    () =>
      filterByScope(leads).filter((l) => l.stage !== "Converted" && l.stage !== "Lost"),
    [filterByScope, leads]
  );

  const scoredLeads = useMemo(
    () =>
      openLeads
        .map((l) => evaluateLeadConversion(l, followUps, trialBookings))
        .sort((a, b) => b.probabilityPct - a.probabilityPct),
    [openLeads, followUps, trialBookings]
  );

  const visibleLeads = scoredLeads.filter((s) => bucketFilter === "All" || s.bucket === bucketFilter);

  const likelyCount = scoredLeads.filter((s) => s.bucket === "Likely to Convert").length;
  const trialCount = scoredLeads.filter((s) => s.bucket === "Trial Pending Conversion").length;
  const immediateCount = scoredLeads.filter((s) => s.bucket === "Immediate Follow-up").length;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <KpiCard title="Likely to Convert (Demo)" value={likelyCount} icon={Users} accent />
        <KpiCard title="Trial Pending Conversion" value={trialCount} icon={Calendar} />
        <KpiCard title="Immediate Follow-up Needed" value={immediateCount} icon={Phone} />
      </div>

      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex items-center gap-3">
            <div className="w-60">
              <SelectField
                value={bucketFilter}
                onChange={(e) => setBucketFilter(e.target.value)}
                options={[
                  { label: "All Lead Segments", value: "All" },
                  { label: "Likely to Convert", value: "Likely to Convert" },
                  { label: "Trial Pending Conversion", value: "Trial Pending Conversion" },
                  { label: "Immediate Follow-up", value: "Immediate Follow-up" },
                  { label: "Low Engagement", value: "Low Engagement" },
                ]}
              />
            </div>
            <Badge variant="warning">Rule-Based Lead Scoring (Demo)</Badge>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              launchCampaign({
                gymId: activeGymId,
                name: "AI Priority Lead Conversion Draft",
                segment: "New leads",
                channel: "WhatsApp",
                templateName: "lead_followup_intro",
                scheduledDate: "2026-12-14",
                audienceSize: visibleLeads.length,
                status: "Draft",
              });
              toast.success("Created WhatsApp campaign draft for filtered leads");
            }}
          >
            <Megaphone className="h-3.5 w-3.5 text-[#075B55]" />
            Create Campaign Draft
          </Button>
        </CardContent>
      </Card>

      <div className="space-y-3">
        {visibleLeads.map(({ lead, probabilityPct, bucket, reasons }) => (
          <Card key={lead.id} className="p-4">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Link href={`/crm/${lead.id}`} className="text-sm font-semibold text-[#202C2B] hover:text-[#075B55]">
                    {lead.fullName}
                  </Link>
                  <Badge variant="default">{bucket}</Badge>
                  <StatusBadge status={lead.stage} />
                  <span className="text-xs text-[#84918D]">
                    {lead.source} · {lead.interestPlan} ({formatINR(lead.estimatedValue)})
                  </span>
                </div>
                <p className="text-xs text-[#84918D]">
                  <strong>Score Reasons:</strong> {reasons.join(" · ")}
                </p>
                <p className="text-[11px] text-[#84918D]">
                  Assigned: {lead.assignedTo} · Enquiry: {formatDate(lead.createdAt)}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <div className="text-right">
                  <p className="text-[10px] uppercase text-[#84918D]">Est. Prob.</p>
                  <p className="text-lg font-bold text-[#075B55] tabular-nums">{probabilityPct}%</p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    addFollowUp({
                      gymId: lead.gymId,
                      branchId: lead.branchId,
                      leadId: lead.id,
                      leadName: lead.fullName,
                      phone: lead.phone,
                      assignedTo: lead.assignedTo,
                      scheduledAt: "2026-12-12 11:00",
                      type: "Phone Call",
                      status: "Pending",
                      notes: `AI Lead Score (${probabilityPct}%) priority follow-up`,
                    });
                    toast.success(`Scheduled follow-up call for ${lead.fullName}`);
                  }}
                >
                  <Phone className="h-3.5 w-3.5" />
                  Schedule Follow-up
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    const nextStaff = staff.find((s) => s.gymId === lead.gymId)?.name ?? "Kabir Malhotra";
                    assignLeadStaff(lead.id, nextStaff);
                    toast.success(`Assigned ${lead.fullName} to ${nextStaff}`);
                  }}
                >
                  Reassign
                </Button>
              </div>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}

export function SmartAttendanceIntelligenceView() {
  const { filterByScope } = useTenantContext();
  const members = useGymStore((s) => s.members);
  const classes = useGymStore((s) => s.classes);
  const trainers = useGymStore((s) => s.trainers);

  const decliningMembers = useMemo(
    () =>
      filterByScope(members)
        .filter((m) => m.status === "Active" && m.visitsThisMonth <= 4)
        .slice(0, 5),
    [filterByScope, members]
  );

  const classUtilData = useMemo(
    () =>
      filterByScope(classes).map((c) => ({
        name: c.title.length > 15 ? `${c.title.slice(0, 13)}…` : c.title,
        utilPct: Math.round((c.bookedMemberIds.length / c.capacity) * 100),
      })),
    [filterByScope, classes]
  );

  const scopedTrainers = useMemo(() => filterByScope(trainers), [filterByScope, trainers]);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard title="Predicted Peak Hours" value="6 PM – 8 PM" subtitle="114 avg hourly rush (Demo)" icon={Users} accent />
        <KpiCard title="Least Active Day" value="Sunday" subtitle="245 avg visits (47% cap)" icon={TrendingDown} />
        <KpiCard title="Morning vs Evening" value="44% / 56%" subtitle="Evening shift heavier" icon={Calendar} />
        <KpiCard title="Declining Attendance" value={decliningMembers.length} subtitle="<= 4 visits this month" icon={TrendingDown} />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ChartCard title="Hourly Floor Occupancy (Demo)" description="Predicted gym floor demand across opening hours">
          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={PEAK_HOURS_DATA} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E4EAE5" vertical={false} />
                <XAxis dataKey="hour" tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} />
                <Tooltip />
                <Bar dataKey="traffic" name="Floor Load" fill="#075B55" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        <ChartCard title="Morning vs Evening Weekly Pattern (Demo)" description="Daily check-in split across the week">
          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={ATTENDANCE_WEEKLY_DATA} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E4EAE5" vertical={false} />
                <XAxis dataKey="day" tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} />
                <Tooltip />
                <Line type="monotone" dataKey="morning" name="Morning" stroke="#0EA5E9" strokeWidth={2} />
                <Line type="monotone" dataKey="evening" name="Evening" stroke="#075B55" strokeWidth={2.5} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <ChartCard title="Studio Class Utilization % (Demo)" description="Current seat occupancy by class">
          <div className="h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={classUtilData} margin={{ top: 8, right: 10, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E4EAE5" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 10, fill: "#84918D" }} axisLine={false} tickLine={false} />
                <YAxis unit="%" tick={{ fontSize: 10, fill: "#84918D" }} axisLine={false} tickLine={false} />
                <Tooltip />
                <Bar dataKey="utilPct" name="Utilization %" fill="#202C2B" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">Members with Declining Attendance</CardTitle>
            <CardDescription>Active members with &le;4 visits in December</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {decliningMembers.map((m) => (
              <Link
                key={m.id}
                href={`/members/${m.id}`}
                className="flex items-center justify-between rounded-lg border border-[#E4EAE5] p-2.5 hover:bg-[#EEF2EA]"
              >
                <div>
                  <p className="font-semibold text-[#202C2B]">{m.fullName}</p>
                  <p className="text-[11px] text-[#84918D]">Last visit {formatDate(m.lastVisitDate)}</p>
                </div>
                <Badge variant="warning">{m.visitsThisMonth} visits</Badge>
              </Link>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">Schedule &amp; Trainer Suggestions</CardTitle>
            <CardDescription>Data-backed optimization ideas</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            <div className="rounded-lg border border-[#A8D5C8] bg-[#E8F3EF] p-3 text-[#075B55]">
              <strong>Shift Suggestion:</strong> Add 1 coach shift during 6–8 PM peak rush; mid-day slots (12–3 PM) average only 28 visits.
            </div>
            <div className="rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-3 text-[#202C2B]">
              <strong>Sunday Recovery Promo:</strong> Promote Sunday 10 AM Functional Recovery &amp; Mobility classes to lift 47% Sunday floor usage.
            </div>
            <div className="rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-3 text-[#202C2B]">
              <strong>Trainer Workload:</strong> {scopedTrainers[0]?.name ?? "Vikramjeet"} &amp; Zaid handle highest PT volume; route off-peak clients to coaches under 75% load.
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
