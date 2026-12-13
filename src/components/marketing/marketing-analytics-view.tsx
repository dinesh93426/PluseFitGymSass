"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCheck,
  Eye,
  IndianRupee,
  RefreshCw,
  TrendingUp,
  UserPlus,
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
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { formatINR } from "@/lib/format";

const ENGAGEMENT_SERIES = [
  { month: "Jul", deliveryRate: 93, readRate: 74, conversionRate: 11 },
  { month: "Aug", deliveryRate: 94, readRate: 77, conversionRate: 13 },
  { month: "Sep", deliveryRate: 95, readRate: 80, conversionRate: 14 },
  { month: "Oct", deliveryRate: 96, readRate: 82, conversionRate: 16 },
  { month: "Nov", deliveryRate: 96, readRate: 85, conversionRate: 18 },
  { month: "Dec", deliveryRate: 97, readRate: 87, conversionRate: 21 },
];

export function MarketingAnalyticsView() {
  const { activeGymId, gymBranches, activeBranchId } = useTenantContext();
  const waCampaigns = useGymStore((s) => s.waCampaigns);
  const waAutomations = useGymStore((s) => s.waAutomations);

  const [dateFilter, setDateFilter] = useState("90d");
  const [branchFilter, setBranchFilter] = useState(activeBranchId);

  const metrics = useMemo(() => {
    const scale = dateFilter === "30d" ? 0.65 : dateFilter === "7d" ? 0.3 : 1;
    const campaigns = waCampaigns.filter(
      (c) =>
        (c.gymId === activeGymId || activeGymId === "gym-2") &&
        (branchFilter === "all" || !c.branchId || c.branchId === branchFilter)
    );
    const totalSent = campaigns.reduce((s, c) => s + c.sent, 0) + Math.round(
      waAutomations.reduce((s, a) => s + a.sentCount, 0) * scale
    );
    const cmpDelivered = campaigns.reduce((s, c) => s + c.delivered, 0);
    const cmpRead = campaigns.reduce((s, c) => s + c.read, 0);
    const cmpReplied = campaigns.reduce((s, c) => s + c.replied, 0);
    const cmpSent = campaigns.reduce((s, c) => s + c.sent, 0);

    const deliveryRate = cmpSent ? ((cmpDelivered / cmpSent) * 100).toFixed(1) : "96.2";
    const readRate = cmpDelivered ? ((cmpRead / cmpDelivered) * 100).toFixed(1) : "85.4";
    const failedRate = cmpSent ? (((cmpSent - cmpDelivered) / cmpSent) * 100).toFixed(1) : "3.8";
    const engagementRate = cmpDelivered ? ((cmpReplied / cmpDelivered) * 100).toFixed(1) : "19.2";

    const leadsConverted = Math.max(
      1,
      Math.round(campaigns.reduce((s, c) => s + (c.leadsConverted ?? 4), 0) * scale)
    );
    const renewalsInfluenced = Math.max(
      1,
      Math.round(campaigns.reduce((s, c) => s + (c.renewalsInfluenced ?? 7), 0) * scale)
    );
    const campaignRevenue = Math.round(
      campaigns.reduce((s, c) => s + c.revenueGenerated, 0) * scale
    );

    return {
      totalSent,
      deliveryRate,
      readRate,
      failedRate,
      engagementRate,
      leadsConverted,
      renewalsInfluenced,
      campaignRevenue,
      campaigns,
    };
  }, [waCampaigns, waAutomations, activeGymId, branchFilter, dateFilter]);

  const revenueByCampaign = useMemo(
    () =>
      metrics.campaigns
        .filter((c) => c.revenueGenerated > 0)
        .map((c) => ({
          name: c.name.length > 18 ? `${c.name.slice(0, 16)}…` : c.name,
          revenue: c.revenueGenerated,
          renewals: c.renewalsInfluenced ?? 0,
        })),
    [metrics.campaigns]
  );

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex items-center gap-2">
            <Badge variant="warning">Demo Performance Data</Badge>
            <span className="text-xs text-[#84918D]">
              All conversion, renewal, and revenue attribution figures are simulated from local prototype data.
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
          title="Campaign Delivery Rate (Demo)"
          value={`${metrics.deliveryRate}%`}
          delta="Healthy sender score"
          deltaType="up"
          icon={CheckCheck}
        />
        <KpiCard
          title="Message Read Rate (Demo)"
          value={`${metrics.readRate}%`}
          delta={`${metrics.engagementRate}% reply engagement`}
          deltaType="up"
          icon={Eye}
        />
        <KpiCard
          title="Failed Message Rate (Demo)"
          value={`${metrics.failedRate}%`}
          delta="Opt-outs & DND filtered"
          icon={AlertTriangle}
        />
        <KpiCard
          title="Revenue Associated (Demo)"
          value={formatINR(metrics.campaignRevenue)}
          delta={`${metrics.renewalsInfluenced} renewals · ${metrics.leadsConverted} leads`}
          deltaType="up"
          icon={IndianRupee}
          accent
        />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <KpiCard
          title="Lead Conversions (Demo)"
          value={metrics.leadsConverted}
          subtitle="Converted from trial & follow-up campaigns"
          icon={UserPlus}
        />
        <KpiCard
          title="Renewals Influenced (Demo)"
          value={metrics.renewalsInfluenced}
          subtitle="Renewed within 72h of automated nudge"
          icon={RefreshCw}
        />
        <KpiCard
          title="Campaign Engagement (Demo)"
          value={`${metrics.engagementRate}%`}
          subtitle="Direct member/lead replies"
          icon={TrendingUp}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ChartCard
          title="Delivery, Read & Conversion Rate Trend (Demo)"
          description="Monthly percentage performance across simulated campaigns"
        >
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={ENGAGEMENT_SERIES} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E4EAE5" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 12, fill: "#84918D" }} axisLine={false} tickLine={false} />
                <YAxis unit="%" tick={{ fontSize: 12, fill: "#84918D" }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ borderRadius: "8px", border: "1px solid #E4EAE5", fontSize: "12px" }} />
                <Line type="monotone" dataKey="deliveryRate" name="Delivery %" stroke="#27845C" strokeWidth={2.5} />
                <Line type="monotone" dataKey="readRate" name="Read %" stroke="#075B55" strokeWidth={2.5} />
                <Line type="monotone" dataKey="conversionRate" name="Conversion %" stroke="#6D9FC4" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        <ChartCard
          title="Campaign Revenue Attribution (Demo INR)"
          description="Estimated membership & renewal revenue linked per campaign"
        >
          {revenueByCampaign.length === 0 ? (
            <div className="flex h-[260px] items-center justify-center text-xs text-[#84918D]">
              No attributed campaign revenue for this branch filter.
            </div>
          ) : (
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={revenueByCampaign} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E4EAE5" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} />
                  <Tooltip
                    formatter={(val) => formatINR(Number(val))}
                    contentStyle={{ borderRadius: "8px", border: "1px solid #E4EAE5", fontSize: "12px" }}
                  />
                  <Bar dataKey="revenue" name="Demo Revenue" fill="#075B55" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </ChartCard>
      </div>
    </div>
  );
}
