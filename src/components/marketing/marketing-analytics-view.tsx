"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCheck,
  Eye,
  IndianRupee,
  RefreshCw,
  Send,
  TrendingUp,
} from "lucide-react";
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
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { SelectField } from "@/components/ui/select";
import { useAuthStore } from "@/store/useAuthStore";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { formatINR, getLocalYmd } from "@/lib/format";
import { whatsappService, type WhatsAppMessageStats } from "@/services/whatsapp.service";
import type { WhatsAppCampaign } from "@/types/gym";

export function MarketingAnalyticsView() {
  const { activeGymId, gymBranches, activeBranchId } = useTenantContext();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const canViewWhatsApp = useAuthStore((s) => s.hasPermission("whatsapp.view"));
  const waCampaigns = useGymStore((s) => s.waCampaigns);
  const waLogs = useGymStore((s) => s.waLogs);
  const waAutomations = useGymStore((s) => s.waAutomations);

  const [dateFilter, setDateFilter] = useState("90d");
  const [branchFilter, setBranchFilter] = useState(activeBranchId);
  const [liveStats, setLiveStats] = useState<WhatsAppMessageStats | null>(null);
  const [liveCampaigns, setLiveCampaigns] = useState<WhatsAppCampaign[]>([]);

  useEffect(() => {
    if (!isAuthenticated || !canViewWhatsApp) return;
    let cancelled = false;
    const branchId = branchFilter === "all" ? undefined : branchFilter;
    void Promise.allSettled([
      whatsappService.getMessageStats(),
      whatsappService.listCampaigns({ limit: 50 }),
    ]).then(([statsRes, cmpRes]) => {
      if (cancelled) return;
      void branchId;
      if (statsRes.status === "fulfilled" && statsRes.value) {
        setLiveStats(statsRes.value);
      }
      if (cmpRes.status === "fulfilled" && cmpRes.value) {
        setLiveCampaigns(
          cmpRes.value.items.map((item) => {
            const template = item.template as Record<string, unknown> | undefined;
            const progress = item.progress as Record<string, unknown> | undefined;
            const sent = Number(progress?.sent ?? 0);
            const delivered = Number(progress?.delivered ?? 0);
            const read = Number(progress?.read ?? 0);
            return {
              id: String(item.id),
              gymId: String(item.organizationId ?? activeGymId),
              branchId: typeof item.branchId === "string" ? item.branchId : undefined,
              name: String(item.name ?? "WhatsApp Campaign"),
              segment: String(item.audienceType ?? "MEMBERS").replaceAll("_", " "),
              channel: "WhatsApp" as const,
              templateName: String(template?.name ?? ""),
              scheduledDate: typeof item.scheduledAt === "string" ? item.scheduledAt.slice(0, 10) : "",
              scheduledTime: "",
              audienceSize: Number(item.audienceSize ?? 0),
              sent: sent + delivered + read,
              delivered: delivered + read,
              read,
              replied: 0,
              revenueGenerated: 0,
              status: "Completed",
            };
          })
        );
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, canViewWhatsApp, branchFilter, activeGymId]);

  const cutoffYmd =
    dateFilter === "7d" ? getLocalYmd(-6) : dateFilter === "30d" ? getLocalYmd(-29) : getLocalYmd(-89);

  const metrics = useMemo(() => {
    const sourceCampaigns = liveCampaigns.length > 0 ? liveCampaigns : waCampaigns;
    const campaigns = sourceCampaigns.filter(
      (c) =>
        c.gymId === activeGymId &&
        (branchFilter === "all" || !c.branchId || c.branchId === branchFilter) &&
        (!c.scheduledDate || c.scheduledDate >= cutoffYmd)
    );
    const logs = waLogs.filter(
      (l) =>
        l.gymId === activeGymId &&
        (branchFilter === "all" || !l.branchId || l.branchId === branchFilter) &&
        (!l.timestamp || l.timestamp >= cutoffYmd)
    );

    const logAttempts = logs.length;
    const logAccepted = logs.filter((l) => l.status !== "Failed").length;
    const logDelivered = logs.filter((l) => l.status === "Delivered" || l.status === "Read").length;
    const logRead = logs.filter((l) => l.status === "Read").length;
    const logFailed = logs.filter((l) => l.status === "Failed").length;

    const totalAttempts = liveStats ? liveStats.totalOutbound : logAttempts;
    const totalAccepted = liveStats
      ? (liveStats.sent ?? 0) + liveStats.delivered + liveStats.read
      : logAccepted;
    const totalDelivered = liveStats ? liveStats.delivered + liveStats.read : logDelivered;
    const totalRead = liveStats ? liveStats.read : logRead;
    const totalFailed = liveStats ? liveStats.failed : logFailed;

    const deliveryRate =
      totalAttempts > 0 ? ((totalDelivered / totalAttempts) * 100).toFixed(1) : "0.0";
    const readRate =
      totalDelivered > 0 ? ((totalRead / totalDelivered) * 100).toFixed(1) : "0.0";
    const failedRate =
      totalAttempts > 0 ? ((totalFailed / totalAttempts) * 100).toFixed(1) : "0.0";
    const acceptanceRate =
      totalAttempts > 0 ? ((totalAccepted / totalAttempts) * 100).toFixed(1) : "0.0";

    const activeRulesCount = waAutomations.filter(
      (a) => a.gymId === activeGymId && a.isActive
    ).length;
    const campaignRevenue = campaigns.reduce((s, c) => s + c.revenueGenerated, 0);

    return {
      totalAttempts,
      totalAccepted,
      totalDelivered,
      totalRead,
      totalFailed,
      deliveryRate,
      readRate,
      failedRate,
      acceptanceRate,
      activeRulesCount,
      campaignRevenue,
      campaigns,
      logs,
    };
  }, [liveCampaigns, waCampaigns, waLogs, waAutomations, liveStats, activeGymId, branchFilter, cutoffYmd]);

  const engagementSeries = useMemo(() => {
    const now = new Date();
    const buckets = Array.from({ length: 6 }, (_, idx) => {
      const d = new Date(now.getFullYear(), now.getMonth() - (5 - idx), 1);
      return {
        monthKey: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`,
        month: d.toLocaleDateString("en", { month: "short" }),
        attempts: 0,
        accepted: 0,
        delivered: 0,
        read: 0,
      };
    });
    const map = new Map(buckets.map((b) => [b.monthKey, b]));
    metrics.logs.forEach((l) => {
      const key = (l.timestamp || "").slice(0, 7);
      const b = map.get(key);
      if (!b) return;
      b.attempts += 1;
      if (l.status !== "Failed") b.accepted += 1;
      if (l.status === "Delivered" || l.status === "Read") b.delivered += 1;
      if (l.status === "Read") b.read += 1;
    });
    return buckets.map((b) => ({
      month: b.month,
      deliveryRate: b.attempts > 0 ? Math.round((b.delivered / b.attempts) * 100) : 0,
      readRate: b.delivered > 0 ? Math.round((b.read / b.delivered) * 100) : 0,
      acceptanceRate: b.attempts > 0 ? Math.round((b.accepted / b.attempts) * 100) : 0,
    }));
  }, [metrics.logs]);

  const campaignDeliveryChart = useMemo(
    () =>
      metrics.campaigns
        .filter((c) => c.audienceSize > 0 || c.delivered > 0)
        .slice(0, 6)
        .map((c) => ({
          name: c.name.length > 18 ? `${c.name.slice(0, 16)}…` : c.name,
          delivered: c.delivered,
          read: c.read,
        })),
    [metrics.campaigns]
  );

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex items-center gap-2">
            <Badge variant="success">Live Telemetry</Badge>
            <span className="text-xs text-[#84918D]">
              Delivery, read, failure, and campaign dispatch metrics computed directly from WhatsApp Cloud logs.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-44">
              <SelectField
                value={branchFilter}
                onChange={(e) => setBranchFilter(e.target.value)}
                options={[
                  { label: "All Branches", value: "all" },
                  ...gymBranches.map((b) => ({ label: b.name, value: b.id })),
                ]}
              />
            </div>
            <div className="w-36">
              <SelectField
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
                options={[
                  { label: "Last 7 Days", value: "7d" },
                  { label: "Last 30 Days", value: "30d" },
                  { label: "Last 90 Days", value: "90d" },
                ]}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          title="Delivery Rate"
          value={`${metrics.deliveryRate}%`}
          subtitle={`${metrics.totalDelivered} delivered of ${metrics.totalAttempts}`}
          icon={CheckCheck}
        />
        <KpiCard
          title="Message Read Rate"
          value={`${metrics.readRate}%`}
          subtitle={`${metrics.totalRead} read receipts logged`}
          icon={Eye}
        />
        <KpiCard
          title="Failed Message Rate"
          value={`${metrics.failedRate}%`}
          subtitle={`${metrics.totalFailed} failed attempts`}
          icon={AlertTriangle}
        />
        <KpiCard
          title="Campaign Revenue"
          value={formatINR(metrics.campaignRevenue)}
          subtitle={`${metrics.campaigns.length} campaigns tracked`}
          icon={IndianRupee}
          accent
        />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <KpiCard
          title="Meta Acceptance Rate"
          value={`${metrics.acceptanceRate}%`}
          subtitle={`${metrics.totalAccepted} messages accepted`}
          icon={Send}
        />
        <KpiCard
          title="Active Automation Rules"
          value={metrics.activeRulesCount}
          subtitle="Live reminder & birthday triggers"
          icon={RefreshCw}
        />
        <KpiCard
          title="Total Campaigns"
          value={metrics.campaigns.length}
          subtitle="Tracked across active branches"
          icon={TrendingUp}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ChartCard
          title="Acceptance, Delivery & Read Rate Trend"
          description="Monthly percentage performance from recorded WhatsApp dispatches"
        >
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={engagementSeries} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E4EAE5" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 12, fill: "#84918D" }} axisLine={false} tickLine={false} />
                <YAxis unit="%" domain={[0, 100]} tick={{ fontSize: 12, fill: "#84918D" }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ borderRadius: "8px", border: "1px solid #E4EAE5", fontSize: "12px" }} />
                <Line type="monotone" dataKey="acceptanceRate" name="Accepted %" stroke="#6D9FC4" strokeWidth={2} />
                <Line type="monotone" dataKey="deliveryRate" name="Delivery %" stroke="#27845C" strokeWidth={2.5} />
                <Line type="monotone" dataKey="readRate" name="Read %" stroke="#075B55" strokeWidth={2.5} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        <ChartCard
          title="Campaign Delivery Volume"
          description="Delivered vs read messages per launched campaign"
        >
          {campaignDeliveryChart.length === 0 ? (
            <div className="flex h-[260px] items-center justify-center text-xs text-[#84918D]">
              No WhatsApp campaigns launched in this period yet.
            </div>
          ) : (
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={campaignDeliveryChart} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E4EAE5" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ borderRadius: "8px", border: "1px solid #E4EAE5", fontSize: "12px" }} />
                  <Bar dataKey="delivered" name="Delivered" fill="#075B55" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="read" name="Read" fill="#27845C" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </ChartCard>
      </div>
    </div>
  );
}
