"use client";

import React, { useEffect, useMemo, useState } from "react";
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
import { useAuthStore } from "@/store/useAuthStore";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { formatDate, formatINR } from "@/lib/format";
import { whatsappService, type WhatsAppMessageStats } from "@/services/whatsapp.service";
import type { WhatsAppCampaign } from "@/types/gym";

const CHANNEL_COLORS: Record<string, string> = {
  WhatsApp: "#075B55",
  SMS: "#0EA5E9",
  Email: "#0B7168",
};

interface MarketingDashboardProps {
  onNavigateTab?: (tab: string) => void;
}

function mapCampaignStatus(raw: unknown): WhatsAppCampaign["status"] {
  switch (String(raw ?? "DRAFT").toUpperCase()) {
    case "RUNNING":
      return "Running";
    case "SCHEDULED":
      return "Scheduled";
    case "COMPLETED":
      return "Completed";
    case "PAUSED":
      return "Paused";
    case "FAILED":
      return "Failed";
    default:
      return "Draft";
  }
}

export function MarketingDashboard({ onNavigateTab }: MarketingDashboardProps) {
  const { activeGymId, activeBranchId } = useTenantContext();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const canViewWhatsApp = useAuthStore((s) => s.hasPermission("whatsapp.view"));
  const waCampaigns = useGymStore((s) => s.waCampaigns);
  const waLogs = useGymStore((s) => s.waLogs);
  const [trendRange, setTrendRange] = useState<"weekly" | "monthly">("weekly");
  const [liveStats, setLiveStats] = useState<WhatsAppMessageStats | null>(null);
  const [liveCampaigns, setLiveCampaigns] = useState<WhatsAppCampaign[]>([]);

  useEffect(() => {
    if (!isAuthenticated || !canViewWhatsApp) return;
    let cancelled = false;
    void Promise.allSettled([
      whatsappService.getMessageStats(),
      whatsappService.listCampaigns({ limit: 50 }),
    ]).then(([statsRes, cmpRes]) => {
      if (cancelled) return;
      if (statsRes.status === "fulfilled" && statsRes.value) {
        setLiveStats(statsRes.value);
      }
      if (cmpRes.status === "fulfilled" && cmpRes.value) {
        setLiveCampaigns(
          cmpRes.value.items.map((item) => {
            const template = item.template as Record<string, unknown> | undefined;
            const progress = item.progress as Record<string, unknown> | undefined;
            const scheduledAt = typeof item.scheduledAt === "string" ? item.scheduledAt : item.createdAt;
            const sent = Number(progress?.sent ?? 0);
            const delivered = Number(progress?.delivered ?? 0);
            const read = Number(progress?.read ?? 0);
            return {
              id: String(item.id),
              gymId: String(item.organizationId ?? activeGymId),
              branchId: typeof item.branchId === "string" ? item.branchId : undefined,
              name: String(item.name ?? "WhatsApp Campaign"),
              description: typeof item.description === "string" ? item.description : undefined,
              segment: String(item.audienceType ?? "MEMBERS").replaceAll("_", " "),
              channel: "WhatsApp" as const,
              templateName: String(template?.name ?? ""),
              scheduledDate: typeof scheduledAt === "string" ? scheduledAt.slice(0, 10) : "",
              scheduledTime:
                typeof scheduledAt === "string"
                  ? new Date(scheduledAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
                  : "",
              audienceSize: Number(item.audienceSize ?? 0),
              sent: sent + delivered + read,
              delivered: delivered + read,
              read,
              replied: 0,
              revenueGenerated: 0,
              status: mapCampaignStatus(item.status),
            };
          })
        );
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, canViewWhatsApp, activeGymId]);

  const gymCampaigns = useMemo(() => {
    const source = liveCampaigns.length > 0 ? liveCampaigns : waCampaigns;
    return source.filter(
      (c) =>
        c.gymId === activeGymId &&
        (activeBranchId === "all" || !c.branchId || c.branchId === activeBranchId)
    );
  }, [liveCampaigns, waCampaigns, activeGymId, activeBranchId]);

  const gymLogs = useMemo(
    () =>
      waLogs.filter(
        (l) =>
          l.gymId === activeGymId &&
          (activeBranchId === "all" || !l.branchId || l.branchId === activeBranchId)
      ),
    [waLogs, activeGymId, activeBranchId]
  );

  const stats = useMemo(() => {
    const acceptedLogs = gymLogs.filter((l) => l.status !== "Failed").length;
    const deliveredLogs = gymLogs.filter((l) => l.status === "Delivered" || l.status === "Read").length;
    const readLogs = gymLogs.filter((l) => l.status === "Read").length;
    const failedLogs = gymLogs.filter((l) => l.status === "Failed").length;

    const totalSent = liveStats
      ? (liveStats.sent ?? 0) + liveStats.delivered + liveStats.read
      : acceptedLogs;
    const totalDelivered = liveStats ? liveStats.delivered + liveStats.read : deliveredLogs;
    const totalRead = liveStats ? liveStats.read : readLogs;
    const totalFailed = liveStats ? liveStats.failed : failedLogs;
    const totalAttempts = liveStats ? liveStats.totalOutbound : gymLogs.length;

    const activeCampaigns = gymCampaigns.filter((c) => c.status === "Running").length;
    const scheduledCampaigns = gymCampaigns.filter((c) => c.status === "Scheduled").length;

    return {
      totalSent,
      totalDelivered,
      totalRead,
      totalFailed,
      totalAttempts,
      activeCampaigns,
      scheduledCampaigns,
      deliveryRate: totalSent > 0 ? Math.round((totalDelivered / totalSent) * 100) : 0,
      readRate: totalDelivered > 0 ? Math.round((totalRead / totalDelivered) * 100) : 0,
    };
  }, [liveStats, gymCampaigns, gymLogs]);

  const trendData = useMemo(() => {
    const now = new Date();
    if (trendRange === "weekly") {
      const buckets = Array.from({ length: 7 }, (_, idx) => {
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (6 - idx));
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        return {
          key,
          label: d.toLocaleDateString("en-IN", { weekday: "short" }),
          sent: 0,
          delivered: 0,
          read: 0,
        };
      });
      const map = new Map(buckets.map((b) => [b.key, b]));
      gymLogs.forEach((l) => {
        const key = (l.timestamp || "").slice(0, 10);
        const bucket = map.get(key);
        if (!bucket) return;
        if (l.status !== "Failed") bucket.sent += 1;
        if (l.status === "Delivered" || l.status === "Read") bucket.delivered += 1;
        if (l.status === "Read") bucket.read += 1;
      });
      return buckets;
    }

    const buckets = Array.from({ length: 6 }, (_, idx) => {
      const d = new Date(now.getFullYear(), now.getMonth() - (5 - idx), 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      return {
        key,
        label: d.toLocaleDateString("en", { month: "short" }),
        sent: 0,
        delivered: 0,
        read: 0,
      };
    });
    const map = new Map(buckets.map((b) => [b.key, b]));
    gymLogs.forEach((l) => {
      const key = (l.timestamp || "").slice(0, 7);
      const bucket = map.get(key);
      if (!bucket) return;
      if (l.status !== "Failed") bucket.sent += 1;
      if (l.status === "Delivered" || l.status === "Read") bucket.delivered += 1;
      if (l.status === "Read") bucket.read += 1;
    });
    return buckets;
  }, [trendRange, gymLogs]);

  const campaignPerfData = useMemo(
    () =>
      gymCampaigns
        .filter((c) => c.sent > 0 || c.delivered > 0)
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
    if (gymLogs.length > 0) {
      gymLogs.forEach((l) => {
        const ch = l.channel ?? "WhatsApp";
        counts[ch] = (counts[ch] ?? 0) + 1;
      });
    } else if (liveStats && liveStats.totalOutbound > 0) {
      counts.WhatsApp = liveStats.totalOutbound;
    } else {
      gymCampaigns.forEach((c) => {
        const ch = c.channel ?? "WhatsApp";
        counts[ch] = (counts[ch] ?? 0) + c.sent;
      });
    }
    return Object.entries(counts)
      .map(([name, value]) => ({ name, value }))
      .filter((d) => d.value > 0);
  }, [gymCampaigns, gymLogs, liveStats]);

  const upcomingScheduled = useMemo(
    () => gymCampaigns.filter((c) => c.status === "Scheduled" || c.status === "Draft"),
    [gymCampaigns]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#A8D5C8] bg-[#E8F3EF] px-4 py-2.5 text-xs text-[#075B55]">
        <span>
          <strong>VYQORA Live WhatsApp Telemetry:</strong> Delivery receipts, read statuses, and campaign counts below come directly from your live Meta WhatsApp Cloud logs.
        </span>
        <Badge variant="success">Live Data</Badge>
      </div>

      {/* 6 KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <KpiCard
          title="Total Messages Sent"
          value={stats.totalSent.toLocaleString("en-IN")}
          subtitle={`${stats.totalAttempts.toLocaleString("en-IN")} total dispatches`}
          icon={Send}
          accent
        />
        <KpiCard
          title="Messages Delivered"
          value={stats.totalDelivered.toLocaleString("en-IN")}
          delta={stats.totalSent > 0 ? `${stats.deliveryRate}% rate` : undefined}
          deltaType="up"
          subtitle="Meta webhook ACK"
          icon={CheckCheck}
        />
        <KpiCard
          title="Messages Read"
          value={stats.totalRead.toLocaleString("en-IN")}
          delta={stats.totalDelivered > 0 ? `${stats.readRate}% open` : undefined}
          deltaType="up"
          subtitle="Read receipts logged"
          icon={Eye}
        />
        <KpiCard
          title="Failed Messages"
          value={stats.totalFailed.toLocaleString("en-IN")}
          subtitle="Requires valid opt-in / template"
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
          description="Live outbound messages sent, delivered, and read"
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
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: "#84918D" }} axisLine={false} tickLine={false} />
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

        <ChartCard title="Message Channel Distribution" description="Live outbound volume share by channel">
          {channelDistribution.length === 0 ? (
            <div className="flex h-[240px] items-center justify-center text-xs text-[#84918D]">
              No outbound messages logged yet.
            </div>
          ) : (
            <>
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
            </>
          )}
        </ChartCard>
      </div>

      {/* Charts Row 2 + Activity */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <ChartCard
          className="lg:col-span-2"
          title="Campaign Performance Breakdown"
          description="Delivered, read, and reply counts per WhatsApp campaign"
        >
          {campaignPerfData.length === 0 ? (
            <div className="flex h-[240px] items-center justify-center text-xs text-[#84918D]">
              Launch a campaign to view live performance metrics.
            </div>
          ) : (
            <div className="h-[240px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={campaignPerfData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E4EAE5" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} />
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
            <CardDescription>Latest live campaign dispatches and delivery outcomes</CardDescription>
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
          {gymCampaigns.length === 0 ? (
            <p className="py-6 text-center text-xs text-[#84918D]">
              No WhatsApp campaigns launched yet. Create one from Campaigns & Segments.
            </p>
          ) : (
            <div className="divide-y divide-[#E4EAE5]">
              {gymCampaigns.slice(0, 5).map((cmp) => (
                <div key={cmp.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="font-semibold text-[#202C2B]">{cmp.name}</p>
                      <Badge variant="neutral">{cmp.channel ?? "WhatsApp"}</Badge>
                    </div>
                    <p className="mt-0.5 text-[#84918D]">
                      Audience: {cmp.segment} · Template: <code>{cmp.templateName || "—"}</code> · {formatDate(cmp.scheduledDate)}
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
                    {cmp.revenueGenerated > 0 ? (
                      <div className="text-right">
                        <p className="font-semibold tabular-nums text-[#075B55]">
                          {formatINR(cmp.revenueGenerated)}
                        </p>
                        <p className="text-[11px] text-[#84918D]">Attributed</p>
                      </div>
                    ) : null}
                    <StatusBadge status={cmp.status} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
