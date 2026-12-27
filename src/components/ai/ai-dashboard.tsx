"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  IndianRupee,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Users,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { KpiCard } from "@/components/shared/kpi-card";
import { ChartCard } from "@/components/shared/chart-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { useTenantContext } from "@/hooks/useFilteredData";
import {
  aiService,
  type AiBusinessHealthData,
  type AiChurnSummaryData,
  type AiDailySummaryData,
  type AiRecommendationRecord,
  type AiRenewalInsight,
  type AiRevenueForecastData,
} from "@/services/ai.service";
import { formatDate, formatINR } from "@/lib/format";
import { useAuthStore } from "@/store/useAuthStore";

interface DashboardData {
  health: AiBusinessHealthData | null;
  forecast: AiRevenueForecastData | null;
  churn: AiChurnSummaryData | null;
  renewals: AiRenewalInsight[] | null;
  dailySummary: AiDailySummaryData | null;
  recommendations: AiRecommendationRecord[] | null;
}

function settledValue<T>(
  result: PromiseSettledResult<T>,
  label: string,
  errors: string[]
): T | null {
  if (result.status === "fulfilled") return result.value;
  const reason = result.reason;
  errors.push(`${label}: ${reason instanceof Error ? reason.message : "Request failed"}`);
  return null;
}

function monthLabel(value: string) {
  const [year, month] = value.split("-").map(Number);
  if (!year || !month) return value;
  return new Intl.DateTimeFormat("en-IN", { month: "short", year: "2-digit" }).format(
    new Date(year, month - 1, 1)
  );
}

function compactCurrency(value: number | null | undefined) {
  return value == null ? "—" : formatINR(value, true);
}

function riskLabel(value: string) {
  return value.replaceAll("_", " ").toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());
}

const HEALTH_LABELS: Record<string, string> = {
  revenuePerformance: "Revenue",
  membershipRetention: "Retention",
  memberAttendance: "Attendance",
  leadConversion: "Lead Conversion",
  paymentCollection: "Collections",
  membershipRenewalPerformance: "Renewals",
};

export function AiDashboard({ onNavigateTab }: { onNavigateTab?: (tab: string) => void }) {
  const { activeBranchId } = useTenantContext();
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const [dashboardData, setDashboardData] = useState<DashboardData | null>(null);
  const [loadErrors, setLoadErrors] = useState<string[]>([]);
  const [reloadKey, setReloadKey] = useState(0);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const requestKey = `${activeBranchId ?? "all"}:${reloadKey}`;
  const loading = isAuthenticated && loadedKey !== requestKey;
  const data = isAuthenticated && !loading ? dashboardData : null;
  const visibleErrors = loading ? [] : loadErrors;

  useEffect(() => {
    let cancelled = false;

    if (!isAuthenticated) {
      return () => {
        cancelled = true;
      };
    }

    const branchId = activeBranchId === "all" ? undefined : activeBranchId;

    Promise.allSettled([
      aiService.getBusinessHealth(branchId),
      aiService.getMonthlyRevenueForecast(branchId),
      aiService.getChurnSummary(branchId),
      aiService.getRenewalInsights({ branchId, page: 1, limit: 100 }),
      aiService.getDailySummary(branchId),
      aiService.getRecommendations({ branchId, status: "OPEN", page: 1, limit: 10 }),
    ]).then(([healthResult, forecastResult, churnResult, renewalsResult, summaryResult, recommendationsResult]) => {
      if (cancelled) return;

      const errors: string[] = [];
      const health = settledValue(healthResult, "Business health", errors);
      const forecast = settledValue(forecastResult, "Revenue forecast", errors);
      const churn = settledValue(churnResult, "Churn summary", errors);
      const renewals = settledValue(renewalsResult, "Renewal insights", errors);
      const dailySummary = settledValue(summaryResult, "Daily summary", errors);
      const recommendations = settledValue(recommendationsResult, "Recommendations", errors);

      setDashboardData({
        health,
        forecast,
        churn,
        renewals: renewals?.items ?? null,
        dailySummary,
        recommendations: recommendations?.items ?? null,
      });
      setLoadErrors(errors);
      setLoadedKey(requestKey);
    });

    return () => {
      cancelled = true;
    };
  }, [activeBranchId, isAuthenticated, reloadKey, requestKey]);

  const forecastChartData = useMemo(() => {
    const history = data?.forecast?.monthlyHistory ?? [];
    const projections = data?.forecast?.monthlyProjections ?? [];
    return [
      ...history.map((point) => ({
        month: monthLabel(point.month),
        actual: point.revenueInr,
      })),
      ...projections.map((point) => ({
        month: monthLabel(point.forecastPeriod),
        forecast: point.forecastedRevenueInr,
        lower: point.confidenceLowInr,
        upper: point.confidenceHighInr,
      })),
    ];
  }, [data]);

  const healthFactorData = useMemo(
    () =>
      Object.entries(data?.health?.categoryScores ?? {}).map(([category, score]) => ({
        category: HEALTH_LABELS[category] ?? riskLabel(category),
        score,
      })),
    [data]
  );

  const churn = data?.churn;
  const renewalCount = data?.renewals?.filter(
    (insight) => insight.daysToExpiry != null && insight.daysToExpiry >= 0 && insight.daysToExpiry <= 30
  ).length;
  const memberRiskCount = churn ? churn.highRiskCount + churn.mediumRiskCount : null;
  const expectedGrowth = data?.forecast?.expectedGrowthPct;
  const riskDistribution = [
    { name: "High", value: churn?.highRiskCount ?? 0, color: "#ef4444" },
    { name: "Medium", value: churn?.mediumRiskCount ?? 0, color: "#f59e0b" },
    { name: "Low", value: churn?.lowRiskCount ?? 0, color: "#10b981" },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 rounded-2xl border border-[#dceee8] bg-gradient-to-r from-[#eef8f3] to-[#f8fbf9] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-white p-2 text-[#167a61] shadow-sm">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-semibold text-[#163b32]">Live business intelligence</h2>
              <Badge variant="default">Database-backed</Badge>
            </div>
            <p className="mt-1 text-sm text-[#62756d]">
              Metrics load from your gym data. Forecasts and risk scores are backend estimates, not guaranteed predictions.
              Ask the AI assistant for generated analysis when its Groq backend is configured.
            </p>
          </div>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => setReloadKey((key) => key + 1)}
          disabled={loading}
          className="shrink-0"
        >
          <RefreshCw className={`mr-2 h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      {visibleErrors.length > 0 && (
        <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <p className="font-medium">Some AI dashboard data could not be loaded.</p>
          <ul className="mt-1 list-inside list-disc text-amber-800">
            {visibleErrors.map((error) => <li key={error}>{error}</li>)}
          </ul>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <KpiCard
          title="Business Health"
          value={data?.health ? `${data.health.overallScore} / 100` : "—"}
          subtitle={loading ? "Loading" : data?.health?.methodology ?? "Unavailable"}
          icon={Activity}
          accent
          compactValue
        />
        <KpiCard
          title="Predicted Monthly Revenue"
          value={compactCurrency(data?.forecast?.forecastedRevenueInr)}
          delta={expectedGrowth == null ? "Unavailable" : `${expectedGrowth > 0 ? "+" : ""}${expectedGrowth.toFixed(1)}% forecast`}
          deltaType={expectedGrowth != null && expectedGrowth < 0 ? "down" : "neutral"}
          icon={IndianRupee}
          compactValue
        />
        <KpiCard
          title="Members at Risk"
          value={memberRiskCount == null ? "—" : memberRiskCount.toLocaleString("en-IN")}
          subtitle={churn ? `${churn.highRiskCount} high risk` : "Unavailable"}
          icon={ShieldAlert}
          compactValue
        />
        <KpiCard
          title="Renewals Due in 30 Days"
          value={renewalCount == null ? "—" : renewalCount.toLocaleString("en-IN")}
          subtitle={loading ? "Loading" : data?.renewals ? "Based on expiry dates" : "Unavailable"}
          icon={Users}
          compactValue
        />
        <KpiCard
          title="Revenue at Risk"
          value={compactCurrency(churn?.estimatedRevenueAtRiskInr)}
          subtitle={churn ? "Estimated by churn model" : "Unavailable"}
          icon={AlertTriangle}
          compactValue
        />
        <KpiCard
          title="Open Recommendations"
          value={data?.recommendations ? data.recommendations.length.toLocaleString("en-IN") : "—"}
          subtitle="Backend-generated actions"
          icon={Sparkles}
          compactValue
        />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <ChartCard
          title="Revenue Forecast"
          description="Historical collections and backend projections"
        >
          {forecastChartData.length > 0 ? (
            <div className="h-[210px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={forecastChartData} margin={{ top: 8, right: 8, left: 4, bottom: 0 }}>
                  <defs>
                    <linearGradient id="aiForecastFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#0f766e" stopOpacity={0.25} />
                      <stop offset="95%" stopColor="#0f766e" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e8efec" />
                  <XAxis dataKey="month" tick={{ fontSize: 10 }} />
                  <YAxis width={64} tick={{ fontSize: 10 }} tickFormatter={(value: number) => formatINR(value)} />
                  <Tooltip formatter={(value) => formatINR(Number(value))} />
                  <Area type="monotone" dataKey="forecast" name="Forecast" stroke="#0f766e" fill="url(#aiForecastFill)" connectNulls />
                  <Line type="monotone" dataKey="actual" name="Collected" stroke="#64748b" strokeWidth={2} dot={{ r: 2 }} connectNulls />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="py-16 text-center text-sm text-slate-500">{loading ? "Loading revenue data…" : "Forecast data unavailable."}</p>
          )}
        </ChartCard>

        <ChartCard title="Business Health Factors" description="Backend health assessment by category">
          {healthFactorData.length > 0 ? (
            <div className="h-[210px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={healthFactorData} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e8efec" />
                  <XAxis dataKey="category" tick={{ fontSize: 9 }} interval={0} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} />
                  <Tooltip formatter={(value) => [`${value}/100`, "Score"]} />
                  <Bar dataKey="score" fill="#0f766e" radius={[5, 5, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="py-16 text-center text-sm text-slate-500">{loading ? "Loading health factors…" : "Health data unavailable."}</p>
          )}
        </ChartCard>

        <ChartCard title="Churn Risk Distribution" description="Backend risk classification across members">
          {churn ? (
            <div className="flex h-[210px] items-center">
              <div className="h-full w-1/2">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={riskDistribution}
                      cx="50%"
                      cy="50%"
                      innerRadius={45}
                      outerRadius={72}
                      paddingAngle={3}
                      dataKey="value"
                    >
                      {riskDistribution.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-3 text-sm">
                {riskDistribution.map((entry) => (
                  <div key={entry.name} className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: entry.color }} />
                    <span className="text-slate-600">{entry.name}</span>
                    <span className="font-semibold text-slate-900">{entry.value}</span>
                  </div>
                ))}
                <p className="pt-1 text-xs text-slate-500">{churn.totalMembersEvaluated.toLocaleString("en-IN")} evaluated</p>
              </div>
            </div>
          ) : (
            <p className="py-16 text-center text-sm text-slate-500">{loading ? "Loading churn data…" : "Churn data unavailable."}</p>
          )}
        </ChartCard>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="p-5">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">Priority Alerts</h3>
            <Badge variant="warning">{data?.dailySummary ? data.dailySummary.alerts.length : "—"} alerts</Badge>
          </div>
          <div className="space-y-3">
            {data?.dailySummary?.alerts.length ? data.dailySummary.alerts.map((alert, index) => (
              <div key={`${index}-${alert}`} className="flex gap-3 rounded-xl border border-amber-100 bg-amber-50/70 p-3">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <p className="text-sm text-slate-700">{alert}</p>
              </div>
            )) : (
              <p className="py-8 text-center text-sm text-slate-500">
                {loading ? "Loading alerts…" : data?.dailySummary ? "No current alerts." : "Alert data unavailable."}
              </p>
            )}
          </div>
          <button onClick={() => onNavigateTab?.("retention")} className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-teal-700 hover:text-teal-800">
            Review retention risks <ArrowRight className="h-4 w-4" />
          </button>
        </Card>

        <Card className="p-5">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">Upcoming Renewals</h3>
            <Badge variant="warning">{renewalCount ?? "—"} due soon</Badge>
          </div>
          <div className="space-y-3">
            {data?.renewals?.filter((insight) => insight.daysToExpiry != null && insight.daysToExpiry >= 0 && insight.daysToExpiry <= 30).slice(0, 4).map((insight) => (
              <div key={insight.memberId} className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 p-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-900">{insight.memberName}</p>
                  <p className="text-xs text-slate-500">{insight.membershipPlanName}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-xs font-medium text-slate-700">{insight.daysToExpiry} days</p>
                  <p className="text-xs text-slate-500">{insight.membershipExpiry ? formatDate(insight.membershipExpiry) : "Expiry unavailable"}</p>
                </div>
              </div>
            ))}
            {!loading && data?.renewals?.length === 0 && (
              <p className="py-8 text-center text-sm text-slate-500">No upcoming renewals found.</p>
            )}
            {!loading && data?.renewals?.length && renewalCount === 0 && (
              <p className="py-8 text-center text-sm text-slate-500">No renewals due in the next 30 days.</p>
            )}
            {loading && <p className="py-8 text-center text-sm text-slate-500">Loading renewals…</p>}
            {!loading && data && data.renewals === null && (
              <p className="py-8 text-center text-sm text-slate-500">Renewal data unavailable.</p>
            )}
          </div>
          <button onClick={() => onNavigateTab?.("renewals")} className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-teal-700 hover:text-teal-800">
            View renewal insights <ArrowRight className="h-4 w-4" />
          </button>
        </Card>

        <Card className="p-5">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">Recommended Actions</h3>
            <Badge variant="default">{data?.recommendations ? data.recommendations.length : "—"} open</Badge>
          </div>
          <div className="space-y-3">
            {data?.recommendations?.slice(0, 4).map((recommendation) => (
              <div key={recommendation.id} className="rounded-xl border border-slate-100 p-3">
                <div className="mb-1 flex items-center justify-between gap-2">
                  <p className="line-clamp-1 text-sm font-medium text-slate-900">{recommendation.title}</p>
                  <StatusBadge status={recommendation.priority === "URGENT" ? "High" : riskLabel(recommendation.priority)} />
                </div>
                <p className="line-clamp-2 text-xs text-slate-600">{recommendation.description}</p>
              </div>
            ))}
            {!loading && data?.recommendations?.length === 0 && (
              <p className="py-8 text-center text-sm text-slate-500">No open recommendations.</p>
            )}
            {loading && <p className="py-8 text-center text-sm text-slate-500">Loading recommendations…</p>}
            {!loading && data && data.recommendations === null && (
              <p className="py-8 text-center text-sm text-slate-500">Recommendation data unavailable.</p>
            )}
          </div>
          <button onClick={() => onNavigateTab?.("recommendations")} className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-teal-700 hover:text-teal-800">
            View all recommendations <ArrowRight className="h-4 w-4" />
          </button>
        </Card>
      </div>
    </div>
  );
}
