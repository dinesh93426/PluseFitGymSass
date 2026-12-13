"use client";

import React, { useMemo } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  IndianRupee,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import {
  Area,
  AreaChart,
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
import { KpiCard } from "@/components/shared/kpi-card";
import { ChartCard } from "@/components/shared/chart-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { FORECAST_DATA } from "@/data/engagement-fitness-ai";
import { formatDate, formatINR } from "@/lib/format";
import { evaluateMemberChurn } from "./ai-engine";

const RETENTION_TREND = [
  { month: "Jul", retentionPct: 84 },
  { month: "Aug", retentionPct: 86 },
  { month: "Sep", retentionPct: 85 },
  { month: "Oct", retentionPct: 88 },
  { month: "Nov", retentionPct: 89 },
  { month: "Dec", retentionPct: 91 },
];

const RISK_COLORS: Record<string, string> = {
  High: "#D96C6C",
  Medium: "#F2D77A",
  Low: "#27845C",
};

interface AiDashboardProps {
  onNavigateTab?: (tab: string) => void;
}

export function AiDashboard({ onNavigateTab }: AiDashboardProps) {
  const { activeGymId, filterByScope } = useTenantContext();
  const members = useGymStore((s) => s.members);
  const plans = useGymStore((s) => s.plans);
  const leakageItems = useGymStore((s) => s.leakageItems);
  const aiRecommendations = useGymStore((s) => s.aiRecommendations);
  const aiSettings = useGymStore((s) => s.aiSettings);

  const scopedMembers = useMemo(() => filterByScope(members), [filterByScope, members]);
  const scopedLeakage = useMemo(() => filterByScope(leakageItems), [filterByScope, leakageItems]);

  const analyses = useMemo(
    () => scopedMembers.map((m) => evaluateMemberChurn(m, plans, aiSettings.churnInactivityThresholdDays)),
    [scopedMembers, plans, aiSettings.churnInactivityThresholdDays]
  );

  const metrics = useMemo(() => {
    const highRisk = analyses.filter((a) => a.riskCategory === "High");
    const medRisk = analyses.filter((a) => a.riskCategory === "Medium");
    const lowRisk = analyses.filter((a) => a.riskCategory === "Low");
    const membersAtRisk = highRisk.length + medRisk.length;
    const revenueAtRisk = [...highRisk, ...medRisk].reduce((s, a) => s + a.estimatedRevenueAtRisk, 0);
    const predictedRenewals = analyses.filter((a) => a.daysUntilExpiry >= 0 && a.daysUntilExpiry <= 30).length;
    const openRecs = aiRecommendations.filter(
      (r) => (r.gymId === activeGymId || activeGymId === "gym-2") && (r.status === "Pending" || r.status === "In Progress")
    ).length;

    const healthScore = Math.max(
      62,
      Math.min(96, Math.round(92 - highRisk.length * 2.5 - scopedLeakage.filter((l) => l.status === "Open").length * 1.5))
    );

    const riskDistribution = [
      { name: "High", value: highRisk.length },
      { name: "Medium", value: medRisk.length },
      { name: "Low", value: lowRisk.length },
    ];

    const renewalPredictions = analyses
      .filter((a) => a.daysUntilExpiry >= -5 && a.daysUntilExpiry <= 30)
      .slice(0, 5);

    return {
      healthScore,
      membersAtRisk,
      revenueAtRisk,
      predictedRenewals,
      openRecs,
      riskDistribution,
      renewalPredictions,
      highRiskCount: highRisk.length,
    };
  }, [analyses, aiRecommendations, activeGymId, scopedLeakage]);

  const openLeakage = scopedLeakage.filter((l) => l.status === "Open");

  return (
    <div className="space-y-6">
      {/* Transparent Prototype Banner */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#A8D5C8] bg-[#E8F3EF] px-4 py-3 text-xs text-[#075B55]">
        <span>
          <strong>Simulated Intelligence Mode:</strong> Scores, forecasts, and insights below are calculated via transparent rule-based logic over demo gym records (no live ML model connected yet).
        </span>
        <Badge variant="default">Simulated Demo Data</Badge>
      </div>

      {/* 6 KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <KpiCard
          title="AI Business Health Score"
          value={`${metrics.healthScore} / 100`}
          delta="Strong (Demo)"
          deltaType="up"
          icon={Sparkles}
          accent
        />
        <KpiCard
          title="Predicted Monthly Rev"
          value="₹29.20 L"
          delta="+17.5% Jan Est."
          deltaType="up"
          icon={TrendingUp}
        />
        <KpiCard
          title="Members at Risk"
          value={metrics.membersAtRisk}
          subtitle={`${metrics.highRiskCount} High Priority`}
          icon={ShieldAlert}
        />
        <KpiCard
          title="Predicted Renewals"
          value={metrics.predictedRenewals}
          subtitle="Next 30 days"
          icon={RefreshCw}
        />
        <KpiCard
          title="Revenue at Risk (Demo)"
          value={formatINR(metrics.revenueAtRisk, true)}
          subtitle="Protectable via outreach"
          icon={IndianRupee}
        />
        <KpiCard
          title="Recommended Actions"
          value={metrics.openRecs}
          subtitle="Pending & In Progress"
          icon={Activity}
        />
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <ChartCard
          title="Revenue Prediction Curve (Demo INR)"
          description="Historical monthly actuals vs simulated Q1 2027 forecast"
        >
          <div className="h-[230px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={FORECAST_DATA} margin={{ top: 8, right: 10, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E4EAE5" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} />
                <YAxis
                  tickFormatter={(v) => `₹${(v / 100000).toFixed(0)}L`}
                  tick={{ fontSize: 11, fill: "#84918D" }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip formatter={(v) => formatINR(Number(v ?? 0))} />
                <Area type="monotone" dataKey="forecast" name="Simulated Forecast" stroke="#0B7168" fill="#DCECE5" strokeDasharray="4 4" />
                <Line type="monotone" dataKey="actual" name="Actual" stroke="#075B55" strokeWidth={2.2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        <ChartCard
          title="Member Retention Trend (Demo)"
          description="Monthly active retention percentage"
        >
          <div className="h-[230px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={RETENTION_TREND} margin={{ top: 8, right: 10, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EEF2EA" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} />
                <YAxis domain={[75, 100]} unit="%" tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} />
                <Tooltip />
                <Line type="monotone" dataKey="retentionPct" name="Retention %" stroke="#27845C" strokeWidth={2.5} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        <ChartCard title="Churn Risk Distribution" description="Rule-based segmentation across members">
          <div className="h-[170px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={metrics.riskDistribution}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={42}
                  outerRadius={66}
                  paddingAngle={3}
                >
                  {metrics.riskDistribution.map((entry) => (
                    <Cell key={entry.name} fill={RISK_COLORS[entry.name] ?? "#84918D"} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 space-y-1 border-t border-[#EEF2EA] pt-2 text-xs">
            {metrics.riskDistribution.map((r) => (
              <div key={r.name} className="flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: RISK_COLORS[r.name] }} />
                  {r.name} Risk
                </span>
                <span className="font-semibold tabular-nums">{r.value} members</span>
              </div>
            ))}
          </div>
        </ChartCard>
      </div>

      {/* Bottom Row: Priority Alerts + Renewal Predictions + Recommended Actions */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Priority Alerts */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                <AlertTriangle className="h-4 w-4 text-[#D96C6C]" />
                Priority Business Alerts
              </CardTitle>
              <CardDescription>Leakage &amp; urgent risk flags</CardDescription>
            </div>
            <Link href="/ai/leakage">
              <Button variant="ghost" size="sm" className="h-7 text-xs text-[#075B55]">
                Leakage Audit
              </Button>
            </Link>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            {openLeakage.slice(0, 4).map((lk) => (
              <div key={lk.id} className="rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-2.5 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#202C2B]">{lk.type}</span>
                  <StatusBadge status={lk.severity} />
                </div>
                <p className="text-[#84918D]">
                  {lk.memberName} · <strong className="text-[#D96C6C]">{formatINR(lk.estimatedLossInr)}</strong>
                </p>
              </div>
            ))}
          </CardContent>
        </Card>

        {/* Membership Renewal Predictions */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <div>
              <CardTitle className="text-sm font-semibold">Membership Renewal Predictions</CardTitle>
              <CardDescription>Upcoming expiries &amp; estimated probability</CardDescription>
            </div>
            <Link href="/ai/retention">
              <Button variant="ghost" size="sm" className="h-7 text-xs text-[#075B55]">
                Churn Detail
              </Button>
            </Link>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            {metrics.renewalPredictions.map((item) => (
              <div key={item.member.id} className="flex items-center justify-between rounded-lg border border-[#E4EAE5] p-2.5">
                <div>
                  <p className="font-semibold text-[#202C2B]">{item.member.fullName}</p>
                  <p className="text-[11px] text-[#84918D]">
                    {item.member.currentPlanName} · Ends {formatDate(item.member.planEndDate)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-bold text-[#202C2B] tabular-nums">{item.member.renewalProbability}%</p>
                  <StatusBadge status={item.riskCategory} />
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        {/* Top AI Recommended Actions */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <div>
              <CardTitle className="text-sm font-semibold">Recommended Actions</CardTitle>
              <CardDescription>Highest impact tasks queued</CardDescription>
            </div>
            {onNavigateTab ? (
              <Button variant="ghost" size="sm" className="h-7 text-xs text-[#075B55]" onClick={() => onNavigateTab("recommendations")}>
                All Actions
                <ArrowRight className="h-3 w-3" />
              </Button>
            ) : null}
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            {aiRecommendations.slice(0, 4).map((rec) => (
              <div key={rec.id} className="rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-2.5 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#202C2B] truncate">{rec.title}</span>
                  <StatusBadge status={rec.priority} />
                </div>
                <p className="text-[11px] text-[#075B55] font-medium">{rec.estimatedImpact}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
