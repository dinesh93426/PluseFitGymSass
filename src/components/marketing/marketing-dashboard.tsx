"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CalendarClock,
  CheckCheck,
  Eye,
  Megaphone,
  MessageSquareText,
  Send,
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
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { formatDate, formatINR } from "@/lib/format";

const WEEKLY_TREND_DATA = [
  { label: "Mon", sent: 145, delivered: 141, read: 118 },
  { label: "Tue", sent: 188, delivered: 182, read: 154 },
  { label: "Wed", sent: 210, delivered: 204, read: 171 },
  { label: "Thu", sent: 176, delivered: 170, read: 143 },
  { label: "Fri", sent: 265, delivered: 254, read: 218 },
  { label: "Sat", sent: 312, delivered: 301, read: 264 },
  { label: "Sun", sent: 192, delivered: 185, read: 158 },
];

const MONTHLY_TREND_DATA = [
  { label: "Jul", sent: 1420, delivered: 1365, read: 1102 },
  { label: "Aug", sent: 1680, delivered: 1620, read: 1335 },
  { label: "Sep", sent: 1940, delivered: 1872, read: 1560 },
  { label: "Oct", sent: 2210, delivered: 2138, read: 1794 },
  { label: "Nov", sent: 2640, delivered: 2548, read: 2168 },
  { label: "Dec", sent: 3180, delivered: 3064, read: 2612 },
];

const CHANNEL_COLORS: Record<string, string> = {
  WhatsApp: "#075B55",
  SMS: "#0EA5E9",
  Email: "#0B7168",
};

interface MarketingDashboardProps {
  onNavigateTab?: (tab: string) => void;
}

export function MarketingDashboard({ onNavigateTab }: MarketingDashboardProps) {
  const { activeGymId, activeBranchId } = useTenantContext();
  const waCampaigns = useGymStore((s) => s.waCampaigns);
  const waAutomations = useGymStore((s) => s.waAutomations);
  const waLogs = useGymStore((s) => s.waLogs);
  const [trendRange, setTrendRange] = useState<"weekly" | "monthly">("weekly");

  const gymCampaigns = useMemo(
    () =>
      waCampaigns.filter(
        (c) =>
          (c.gymId === activeGymId || activeGymId === "gym-2") &&
          (activeBranchId === "all" || !c.branchId || c.branchId === activeBranchId)
      ),
    [waCampaigns, activeGymId, activeBranchId]
  );

  const gymAutomations = useMemo(
    () => waAutomations.filter((a) => a.gymId === activeGymId || activeGymId === "gym-2"),
    [waAutomations, activeGymId]
  );

  const gymLogs = useMemo(
    () =>
      waLogs.filter(
        (l) =>
          (l.gymId === activeGymId || activeGymId === "gym-2") &&
          (activeBranchId === "all" || !l.branchId || l.branchId === activeBranchId)
      ),
    [waLogs, activeGymId, activeBranchId]
  );

  const stats = useMemo(() => {
    const autoSent = gymAutomations.reduce((s, a) => s + a.sentCount, 0);
    const cmpSent = gymCampaigns.reduce((s, c) => s + c.sent, 0);
    const totalSent = autoSent + cmpSent;

    const cmpDelivered = gymCampaigns.reduce((s, c) => s + c.delivered, 0);
    const autoDelivered = Math.round(autoSent * 0.96);
    const totalDelivered = autoDelivered + cmpDelivered;

    const cmpRead = gymCampaigns.reduce((s, c) => s + c.read, 0);
    const autoRead = Math.round(autoSent * 0.89);
    const totalRead = autoRead + cmpRead;

    const logFailed = gymLogs.filter((l) => l.status === "Failed").length;
    const totalFailed = Math.max(logFailed, totalSent - totalDelivered);

    const activeCampaigns = gymCampaigns.filter((c) => c.status === "Running").length;
    const scheduledCampaigns = gymCampaigns.filter((c) => c.status === "Scheduled").length;

    return {
      totalSent,
      totalDelivered,
      totalRead,
      totalFailed,
      activeCampaigns,
      scheduledCampaigns,
      deliveryRate: totalSent ? Math.round((totalDelivered / totalSent) * 100) : 0,
      readRate: totalDelivered ? Math.round((totalRead / totalDelivered) * 100) : 0,
    };
  }, [gymAutomations, gymCampaigns, gymLogs]);

  const campaignPerfData = useMemo(
    () =>
      gymCampaigns
        .filter((c) => c.sent > 0)
        .slice(0, 6)
        .map((c) => ({
          name: c.name.length > 20 ? `${c.name.slice(0, 18)}…` : c.name,
          Delivered: c.delivered,
          Read: c.read,
          Replied: c.replied,
        })),
    [gymCampaigns]
  );

  const channelDistribution = useMemo(() => {
    const counts: Record<string, number> = { WhatsApp: 0, SMS: 0, Email: 0 };
    gymCampaigns.forEach((c) => {
      const ch = c.channel ?? "WhatsApp";
      counts[ch] = (counts[ch] ?? 0) + (c.sent || c.audienceSize);
    });
    gymLogs.forEach((l) => {
      const ch = l.channel ?? "WhatsApp";
      counts[ch] = (counts[ch] ?? 0) + 12;
    });
    return Object.entries(counts)
      .map(([name, value]) => ({ name, value }))
      .filter((d) => d.value > 0);
  }, [gymCampaigns, gymLogs]);

  const upcomingScheduled = useMemo(
    () => gymCampaigns.filter((c) => c.status === "Scheduled" || c.status === "Draft"),
    [gymCampaigns]
  );

  const trendData = trendRange === "weekly" ? WEEKLY_TREND_DATA : MONTHLY_TREND_DATA;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#A8D5C8] bg-[#E8F3EF] px-4 py-2.5 text-xs text-[#075B55]">
        <span>
          <strong>Simulation Mode:</strong> Delivery receipts, read metrics, and campaign dispatches shown below use demo state. Real WhatsApp Business / DLT SMS / Email APIs connect on backend integration.
        </span>
        <Badge variant="warning">Demo Sandbox</Badge>
      </div>

      {/* 6 KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <KpiCard
          title="Total Messages Sent"
          value={stats.totalSent.toLocaleString("en-IN")}
          delta="+18.4%"
          deltaType="up"
          subtitle="All channels (Demo)"
          icon={Send}
          accent
        />
        <KpiCard
          title="Messages Delivered"
          value={stats.totalDelivered.toLocaleString("en-IN")}
          delta={`${stats.deliveryRate}% rate`}
          deltaType="up"
          subtitle="Simulated gateway ACK"
          icon={CheckCheck}
        />
        <KpiCard
          title="Messages Read"
          value={stats.totalRead.toLocaleString("en-IN")}
          delta={`${stats.readRate}% open`}
          deltaType="up"
          subtitle="Read receipt logged"
          icon={Eye}
        />
        <KpiCard
          title="Failed Messages"
          value={stats.totalFailed.toLocaleString("en-IN")}
          delta="Opt-outs & invalid"
          deltaType="neutral"
          subtitle="Auto-excluded next run"
          icon={AlertCircle}
        />
        <KpiCard
          title="Active Campaigns"
          value={stats.activeCampaigns}
          subtitle="Currently running"
          icon={Megaphone}
        />
        <KpiCard
          title="Scheduled Campaigns"
          value={stats.scheduledCampaigns}
          subtitle="Queued for dispatch"
          icon={CalendarClock}
        />
      </div>

      {/* Charts Row 1 */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <ChartCard
          className="lg:col-span-2"
          title="Messaging Delivery & Engagement Trends"
          description="Simulated messages sent, delivered, and read across WhatsApp, SMS & Email"
          rightSlot={
            <div className="flex rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setTrendRange("weekly")}
                className={`rounded-md px-2.5 py-1 font-medium cursor-pointer transition-colors ${
                  trendRange === "weekly" ? "bg-white text-[#202C2B] shadow-xs" : "text-[#84918D]"
                }`}
              >
                Weekly
              </button>
              <button
                type="button"
                onClick={() => setTrendRange("monthly")}
                className={`rounded-md px-2.5 py-1 font-medium cursor-pointer transition-colors ${
                  trendRange === "monthly" ? "bg-white text-[#202C2B] shadow-xs" : "text-[#84918D]"
                }`}
              >
                Monthly
              </button>
            </div>
          }
        >
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trendData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E4EAE5" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 12, fill: "#84918D" }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 12, fill: "#84918D" }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    borderRadius: "8px",
                    border: "1px solid #E4EAE5",
                    fontSize: "12px",
                  }}
                />
                <Area type="monotone" dataKey="sent" name="Sent" stroke="#A3ADA8" fill="#EEF2EA" strokeWidth={2} />
                <Area type="monotone" dataKey="delivered" name="Delivered" stroke="#075B55" fill="#DCECE5" strokeWidth={2} />
                <Area type="monotone" dataKey="read" name="Read" stroke="#27845C" fill="#E8F3EF" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        <ChartCard title="Message Channel Distribution" description="Volume share across connected channels">
          <div className="h-[200px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={channelDistribution}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={52}
                  outerRadius={78}
                  paddingAngle={3}
                >
                  {channelDistribution.map((entry) => (
                    <Cell key={entry.name} fill={CHANNEL_COLORS[entry.name] ?? "#84918D"} />
                  ))}
                </Pie>
                <Tooltip contentStyle={{ borderRadius: "8px", border: "1px solid #E4EAE5", fontSize: "12px" }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 space-y-1.5 border-t border-[#EEF2EA] pt-3 text-xs">
            {channelDistribution.map((c) => (
              <div key={c.name} className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-[#202C2B]">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: CHANNEL_COLORS[c.name] ?? "#84918D" }}
                  />
                  {c.name}
                </span>
                <span className="font-semibold tabular-nums text-[#202C2B]">
                  {c.value.toLocaleString("en-IN")} msgs
                </span>
              </div>
            ))}
          </div>
        </ChartCard>
      </div>

      {/* Charts Row 2 + Activity */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <ChartCard
          className="lg:col-span-2"
          title="Campaign Performance Breakdown"
          description="Delivered, read, and reply counts per simulated campaign"
        >
          {campaignPerfData.length === 0 ? (
            <div className="flex h-[240px] items-center justify-center text-xs text-[#84918D]">
              Launch a campaign to view performance metrics.
            </div>
          ) : (
            <div className="h-[240px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={campaignPerfData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E4EAE5" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ borderRadius: "8px", border: "1px solid #E4EAE5", fontSize: "12px" }} />
                  <Bar dataKey="Delivered" fill="#075B55" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Read" fill="#27845C" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Replied" fill="#6D9FC4" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </ChartCard>

        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm font-semibold">Upcoming & Draft Campaigns</CardTitle>
              <Link href="/campaigns">
                <Button variant="ghost" size="sm" className="h-7 text-xs text-[#075B55]">
                  Manage
                </Button>
              </Link>
            </div>
            <CardDescription>Queued dispatches & drafts ready for launch</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {upcomingScheduled.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#84918D]">No scheduled campaigns right now.</p>
            ) : (
              upcomingScheduled.slice(0, 4).map((cmp) => (
                <div
                  key={cmp.id}
                  className="rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-3 text-xs space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-semibold text-[#202C2B]">{cmp.name}</p>
                    <StatusBadge status={cmp.status} />
                  </div>
                  <p className="text-[#84918D]">
                    {cmp.segment} · {cmp.audienceSize} recipients
                  </p>
                  <div className="flex items-center justify-between text-[11px] text-[#84918D]">
                    <span>{cmp.channel ?? "WhatsApp"}</span>
                    <span>{formatDate(cmp.scheduledDate)}</span>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Recent Campaign Activity */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-base">Recent Campaign & Automation Activity</CardTitle>
            <CardDescription>Latest simulated campaign outcomes and revenue attribution</CardDescription>
          </div>
          <div className="flex gap-2">
            {onNavigateTab ? (
              <Button variant="outline" size="sm" onClick={() => onNavigateTab("history")}>
                <MessageSquareText className="h-3.5 w-3.5" />
                View Message Logs
              </Button>
            ) : null}
            <Link href="/campaigns">
              <Button size="sm">Open Campaigns</Button>
            </Link>
          </div>
        </CardHeader>
        <CardContent>
          <div className="divide-y divide-[#E4EAE5]">
            {gymCampaigns.slice(0, 5).map((cmp) => (
              <div key={cmp.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="font-semibold text-[#202C2B]">{cmp.name}</p>
                    <Badge variant="neutral">{cmp.channel ?? "WhatsApp"}</Badge>
                  </div>
                  <p className="mt-0.5 text-[#84918D]">
                    Audience: {cmp.segment} · Template: <code>{cmp.templateName}</code> · {formatDate(cmp.scheduledDate)}
                  </p>
                </div>
                <div className="flex items-center gap-5">
                  <div className="text-right">
                    <p className="font-semibold tabular-nums text-[#202C2B]">
                      {cmp.delivered}/{cmp.audienceSize} delivered
                    </p>
                    <p className="text-[11px] text-[#84918D]">
                      {cmp.read} read · {cmp.replied} replies
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-semibold tabular-nums text-[#075B55]">
                      {formatINR(cmp.revenueGenerated)}
                    </p>
                    <p className="text-[11px] text-[#84918D]">Demo revenue</p>
                  </div>
                  <StatusBadge status={cmp.status} />
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
