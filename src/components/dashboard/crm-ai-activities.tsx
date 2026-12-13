"use client";

import React from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  CalendarCheck2,
  CreditCard,
  RefreshCw,
  ScanLine,
  Sparkles,
  TrendingUp,
  UserPlus,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { AttendanceLog, Lead, Member, PaymentTransaction } from "@/types/gym";
import { formatDate, formatDateTime, formatINR } from "@/lib/format";

export function CrmOverviewCard({ leads }: { leads: Lead[] }) {
  const newLeads = leads.filter((l) => l.stage === "New").length;
  const contacted = leads.filter(
    (l) => l.stage === "Contacted" || l.stage === "Interested" || l.stage === "Negotiation"
  ).length;
  const trials = leads.filter(
    (l) => l.stage === "Trial Scheduled" || l.stage === "Trial Completed"
  ).length;
  const converted = leads.filter((l) => l.stage === "Converted").length;
  const total = leads.length;
  const conversionPct = total > 0 ? Math.round((converted / total) * 100) : 0;

  return (
    <Card className="lg:col-span-6 flex flex-col justify-between">
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <div>
          <CardTitle>CRM Sales Funnel Overview</CardTitle>
          <CardDescription>Lead progression from inquiry to paid membership</CardDescription>
        </div>
        <Link
          href="/crm"
          className="inline-flex items-center gap-0.5 text-xs font-medium text-[#075B55] hover:underline"
        >
          Open Pipeline <ArrowUpRight className="h-3.5 w-3.5" />
        </Link>
      </CardHeader>
      <CardContent className="space-y-4 pt-2">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-[#E4EAE5] bg-[#EEF2EA] p-3">
            <p className="text-[11px] text-[#84918D]">New Leads</p>
            <p className="mt-1 text-xl font-bold text-[#202C2B] tabular-nums">{newLeads}</p>
          </div>
          <div className="rounded-xl border border-[#E4EAE5] bg-[#EEF2EA] p-3">
            <p className="text-[11px] text-[#84918D]">Contacted</p>
            <p className="mt-1 text-xl font-bold text-[#202C2B] tabular-nums">{contacted}</p>
          </div>
          <div className="rounded-xl border border-[#6D9FC4]/35 bg-[#6D9FC4]/12 p-3">
            <p className="text-[11px] text-[#2D5E82]">Trial Bookings</p>
            <p className="mt-1 text-xl font-bold text-[#202C2B] tabular-nums">{trials}</p>
          </div>
          <div className="rounded-xl border border-[#A8D5C8] bg-[#E8F3EF] p-3">
            <p className="text-[11px] text-[#27845C]">Converted</p>
            <p className="mt-1 text-xl font-bold text-[#202C2B] tabular-nums">{converted}</p>
          </div>
        </div>

        <div className="rounded-xl border border-[#E4EAE5] bg-white p-3.5 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-[#202C2B]">Lead-to-Member Conversion Rate</span>
            <span className="font-bold text-[#075B55] tabular-nums">{conversionPct}%</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-[#EEF2EA]">
            <div
              className="h-full rounded-full bg-[#075B55] transition-all"
              style={{ width: `${Math.min(100, conversionPct)}%` }}
            />
          </div>
          <p className="text-[11px] text-[#84918D]">
            {total === 0
              ? "No leads recorded yet — add your first lead in CRM."
              : `${total} total leads in pipeline · ${converted} converted`}
          </p>
        </div>
      </CardContent>
    </Card>
  );
}

export function AiBusinessInsightsCard({
  inactiveCount,
  expiringCount,
}: {
  inactiveCount: number;
  expiringCount: number;
}) {
  const insights = [
    {
      title: `${inactiveCount} member(s) with low recent visits`,
      detail:
        inactiveCount > 0
          ? "Trigger automated WhatsApp coach check-ins to improve member retention."
          : "All active members are visiting consistently.",
      href: "/ai/retention",
      tag: "Retention",
    },
    {
      title: `${expiringCount} membership(s) expiring or expired`,
      detail:
        expiringCount > 0
          ? "Follow up early with renewal plans and payment links."
          : "No immediate membership expiries flagged.",
      href: "/memberships",
      tag: "Renewals",
    },
    {
      title: "Attendance & Peak Floor Hours",
      detail: "View live floor check-ins and peak capacity trends across branches.",
      href: "/attendance",
      tag: "Capacity",
    },
    {
      title: "AI Revenue Forecast & Health Score",
      detail: "Open predictive revenue bands and business health diagnostics.",
      href: "/ai/forecasting",
      tag: "Revenue",
    },
  ];

  return (
    <Card className="border-[#A8D5C8] bg-[#E8F3EF]/55">
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pb-3">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#075B55] text-white shadow-xs">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <CardTitle>AI Business Insights</CardTitle>
              <Badge variant="default">Live Copilot</Badge>
            </div>
            <CardDescription>
              Proactive retention, capacity, and revenue optimization recommendations
            </CardDescription>
          </div>
        </div>
        <Link href="/ai/assistant">
          <Button size="sm">
            <Sparkles className="h-3.5 w-3.5" />
            View AI Insights
          </Button>
        </Link>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
          {insights.map((item) => (
            <Link
              key={item.title}
              href={item.href}
              className="group flex flex-col justify-between rounded-xl border border-[#DCECE5] bg-white p-3.5 transition-all hover:border-[#075B55]/50 hover:shadow-xs"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-full bg-[#E8F3EF] px-2.5 py-0.5 text-[10px] font-semibold text-[#075B55]">
                    {item.tag}
                  </span>
                  <TrendingUp className="h-3.5 w-3.5 text-[#A3ADA8] group-hover:text-[#075B55]" />
                </div>
                <p className="mt-2 text-xs font-semibold text-[#202C2B] leading-snug">
                  {item.title}
                </p>
                <p className="mt-1 text-[11px] text-[#84918D] leading-relaxed">
                  {item.detail}
                </p>
              </div>
              <span className="mt-2.5 inline-flex items-center gap-1 text-[11px] font-semibold text-[#075B55]">
                Take action <ArrowUpRight className="h-3 w-3" />
              </span>
            </Link>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

export function RecentActivitiesTimeline({
  members,
  payments,
  attendance,
  leads,
}: {
  members: Member[];
  payments: PaymentTransaction[];
  attendance: AttendanceLog[];
  leads: Lead[];
}) {
  const newestMember = members[0];
  const latestPaid = payments.find((p) => p.status === "Paid");
  const latestRenewing = members.find((m) => m.membershipHistory.length > 1);
  const latestAtt = attendance[0];
  const latestLead = leads[0];

  const events = [
    {
      id: "ev-1",
      type: "New Member Registration",
      title: newestMember
        ? `${newestMember.fullName} joined on ${newestMember.currentPlanName}`
        : "New member registered",
      time: newestMember ? formatDate(newestMember.joinDate) : "Today",
      icon: UserPlus,
      tone: "bg-[#E8F3EF] text-[#075B55]",
      href: "/members",
    },
    {
      id: "ev-2",
      type: "Membership Renewal",
      title: latestRenewing
        ? `${latestRenewing.fullName} renewed ${latestRenewing.currentPlanName}`
        : "Membership renewed",
      time: latestRenewing ? formatDate(latestRenewing.planStartDate) : "Today",
      icon: RefreshCw,
      tone: "bg-[#E8F3EF] text-[#27845C]",
      href: "/memberships",
    },
    {
      id: "ev-3",
      type: "Successful Payment",
      title: latestPaid
        ? `${formatINR(latestPaid.amount)} received from ${latestPaid.memberName} (${latestPaid.method})`
        : "Payment settled",
      time: latestPaid ? formatDate(latestPaid.date) : "Today",
      icon: CreditCard,
      tone: "bg-[#E8F3EF] text-[#27845C]",
      href: "/payments",
    },
    {
      id: "ev-4",
      type: "Attendance Check-in",
      title: latestAtt
        ? `${latestAtt.memberName} checked in via ${latestAtt.method}`
        : "Gate check-in recorded",
      time: latestAtt ? formatDateTime(latestAtt.checkInTime) : "Just now",
      icon: ScanLine,
      tone: "bg-[#EEF2EA] text-[#202C2B]",
      href: "/attendance",
    },
    {
      id: "ev-5",
      type: "New Enquiry",
      title: latestLead
        ? `${latestLead.fullName} enquired via ${latestLead.source} (${latestLead.interestPlan})`
        : "New enquiry captured",
      time: latestLead ? formatDate(latestLead.createdAt) : "Today",
      icon: CalendarCheck2,
      tone: "bg-[#EBF3F8] text-[#4D7FA4]",
      href: "/crm",
    },
  ];

  return (
    <Card className="lg:col-span-6">
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <div>
          <CardTitle>Recent Activities</CardTitle>
          <CardDescription>Unified timeline across onboarding, renewals, payments, gates &amp; CRM</CardDescription>
        </div>
        <Link href="/notifications" className="text-xs font-medium text-[#075B55] hover:underline">
          All activity
        </Link>
      </CardHeader>
      <CardContent className="pt-2">
        <div className="relative space-y-3 before:absolute before:left-[15px] before:top-2 before:bottom-2 before:w-px before:bg-[#E4EAE5]">
          {events.map((ev) => {
            const Icon = ev.icon;
            return (
              <Link
                key={ev.id}
                href={ev.href}
                className="relative flex items-start gap-3 rounded-lg p-1.5 transition-colors hover:bg-[#EEF2EA]"
              >
                <div
                  className={`relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white shadow-xs ${ev.tone}`}
                >
                  <Icon className="h-3.5 w-3.5" />
                </div>
                <div className="min-w-0 flex-1 pt-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#84918D]">
                      {ev.type}
                    </span>
                    <span className="text-[11px] text-[#A3ADA8] shrink-0">{ev.time}</span>
                  </div>
                  <p className="mt-0.5 text-xs font-medium text-[#202C2B] truncate">{ev.title}</p>
                </div>
              </Link>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
