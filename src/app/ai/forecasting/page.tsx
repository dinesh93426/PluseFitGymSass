"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  IndianRupee,
  LineChart as LineChartIcon,
  RefreshCw,
  TrendingUp,
  Wallet,
  Sparkles,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { toast } from "sonner";
import { PageHeader } from "@/components/shared/page-header";
import { KpiCard } from "@/components/shared/kpi-card";
import { ChartCard } from "@/components/shared/chart-card";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { aiService, type AiRevenueForecastData } from "@/services/ai.service";
import { formatINR } from "@/lib/format";

interface BranchForecastRow {
  branchId: string;
  branchCode: string;
  branchName: string;
  historicalRevenueInr: number;
  forecastedRevenueInr: number;
  expectedGrowthPct: number;
}

function formatMonthLabel(ym: string): string {
  const [y, m] = ym.split("-");
  const date = new Date(Number(y), Number(m) - 1, 1);
  if (Number.isNaN(date.getTime())) return ym;
  return date.toLocaleDateString("en-IN", { month: "short", year: "2-digit" });
}

function formatCompactInr(v: number): string {
  if (v >= 100000) return `₹${(v / 100000).toFixed(1)}L`;
  if (v >= 1000) return `₹${(v / 1000).toFixed(0)}k`;
  return `₹${Math.round(v)}`;
}

export default function RevenueForecastingPage() {
  const { activeBranchId, filterByScope } = useTenantContext();
  const payments = useGymStore((s) => s.payments);
  const invoices = useGymStore((s) => s.invoices);
  const members = useGymStore((s) => s.members);
  const plans = useGymStore((s) => s.plans);

  const [forecast, setForecast] = useState<AiRevenueForecastData | null>(null);
  const [branchRows, setBranchRows] = useState<BranchForecastRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [horizon, setHorizon] = useState<"monthly" | "quarterly">("monthly");

  const loadForecast = useCallback(async () => {
    setLoading(true);
    try {
      const branchParam = activeBranchId && activeBranchId !== "all" ? activeBranchId : undefined;
      const [monthlyRes, branchesRes] = await Promise.all([
        aiService.getMonthlyRevenueForecast(branchParam),
        aiService.getBranchRevenueForecastComparison().catch(() => []),
      ]);
      setForecast(monthlyRes);
      setBranchRows(Array.isArray(branchesRes) ? (branchesRes as BranchForecastRow[]) : []);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load revenue forecast");
    } finally {
      setLoading(false);
    }
  }, [activeBranchId]);

  useEffect(() => {
    void loadForecast();
  }, [loadForecast]);

  const pendingCollections = useMemo(() => {
    const openInvoices = filterByScope(invoices).filter((inv) => {
      if (inv.status === "Paid") return false;
      const bal = inv.balanceDue ?? Math.max(0, inv.total - (inv.amountPaid ?? 0));
      return bal > 0;
    });
    const openMemberIds = new Set(openInvoices.map((inv) => inv.memberId));
    const invoiceTotal = openInvoices.reduce(
      (s, inv) => s + (inv.balanceDue ?? Math.max(0, inv.total - (inv.amountPaid ?? 0))),
      0
    );
    const paymentTotal = filterByScope(payments)
      .filter(
        (p) =>
          (p.status === "Pending" || p.status === "Overdue" || p.status === "Partially Paid") &&
          !openMemberIds.has(p.memberId)
      )
      .reduce((s, p) => s + Math.max(0, p.amount - (p.amountPaid ?? 0)), 0);
    return invoiceTotal + paymentTotal;
  }, [filterByScope, invoices, payments]);

  const expiringRenewals = useMemo(() => {
    const now = Date.now();
    const in30Days = now + 30 * 24 * 60 * 60 * 1000;
    const planPriceMap = new Map(plans.map((p) => [p.id, Number(p.priceInr ?? 0)]));
    const due = filterByScope(members).filter((m) => {
      if (m.status !== "Active" || !m.planEndDate) return false;
      const end = new Date(m.planEndDate).getTime();
      return !Number.isNaN(end) && end >= now && end <= in30Days;
    });
    return {
      count: due.length,
      value: due.reduce((s, m) => s + (planPriceMap.get(m.currentPlanId ?? "") ?? 0), 0),
    };
  }, [filterByScope, members, plans]);

  const chartData = useMemo(() => {
    if (!forecast) return [];
    const history = forecast.monthlyHistory.map((h) => ({
      label: formatMonthLabel(h.month),
      actual: h.revenueInr,
      expected: null as number | null,
      bestCase: null as number | null,
      conservative: null as number | null,
    }));
    const projected = forecast.monthlyProjections.map((p) => ({
      label: formatMonthLabel(p.forecastPeriod),
      actual: null as number | null,
      expected: p.forecastedRevenueInr,
      bestCase: p.confidenceHighInr,
      conservative: p.confidenceLowInr,
    }));
    const combined = [...history, ...projected];
    if (horizon === "monthly") return combined;

    const historicalTotal = history.reduce((s, r) => s + (r.actual ?? 0), 0);
    const expectedTotal = projected.reduce((s, r) => s + (r.expected ?? 0), 0);
    const bestTotal = projected.reduce((s, r) => s + (r.bestCase ?? 0), 0);
    const lowTotal = projected.reduce((s, r) => s + (r.conservative ?? 0), 0);

    return [
      {
        label: "Historical Window",
        actual: historicalTotal,
        expected: null,
        bestCase: null,
        conservative: null,
      },
      {
        label: "Next Quarter (Est.)",
        actual: null,
        expected: expectedTotal,
        bestCase: bestTotal,
        conservative: lowTotal,
      },
    ];
  }, [forecast, horizon]);

  const latestMonthlyActual = useMemo(() => {
    if (!forecast?.monthlyHistory.length) return forecast?.historicalRevenueInr ?? 0;
    return forecast.monthlyHistory[forecast.monthlyHistory.length - 1]?.revenueInr ?? 0;
  }, [forecast]);

  const quarterlyForecastTotal = useMemo(() => {
    if (!forecast?.monthlyProjections.length) return forecast?.forecastedRevenueInr ?? 0;
    return forecast.monthlyProjections.reduce((s, p) => s + p.forecastedRevenueInr, 0);
  }, [forecast]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Revenue Forecasting"
        description="Live revenue projections derived from your historical paid ledger, active expiring memberships, and overdue invoices."
        actions={
          <div className="flex items-center gap-2">
            <div className="flex rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-0.5 text-xs">
              {(["monthly", "quarterly"] as const).map((h) => (
                <button
                  key={h}
                  type="button"
                  onClick={() => setHorizon(h)}
                  className={`rounded-md px-3 py-1.5 capitalize font-medium cursor-pointer ${
                    horizon === h ? "bg-white text-[#202C2B] shadow-xs" : "text-[#84918D]"
                  }`}
                >
                  {h}
                </button>
              ))}
            </div>
            <Button size="sm" variant="outline" onClick={() => void loadForecast()} disabled={loading}>
              <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </Button>
          </div>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#A8D5C8] bg-[#E8F3EF] px-4 py-2.5 text-xs text-[#075B55]">
        <span>
          <strong>Live Database Analysis:</strong> Historical actuals come from verified gym payments; projections incorporate 30-day expiring contracts and recoverable invoice dues.
        </span>
        <Badge variant="success">Live Data</Badge>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <KpiCard
          title="Latest Month Actual"
          value={formatINR(latestMonthlyActual)}
          subtitle="Verified collections"
          icon={IndianRupee}
        />
        <KpiCard
          title="Predicted Next Month"
          value={formatINR(forecast?.forecastedRevenueInr ?? 0)}
          delta={
            forecast
              ? `${forecast.expectedGrowthPct >= 0 ? "+" : ""}${forecast.expectedGrowthPct}% trend`
              : "Loading…"
          }
          deltaType={(forecast?.expectedGrowthPct ?? 0) >= 0 ? "up" : "down"}
          icon={TrendingUp}
          accent
        />
        <KpiCard
          title="Next 3 Months Est."
          value={formatINR(quarterlyForecastTotal)}
          subtitle="Cumulative projection"
          icon={LineChartIcon}
        />
        <KpiCard
          title="Expiring Renewals (30d)"
          value={formatINR(expiringRenewals.value)}
          subtitle={`${expiringRenewals.count} active contracts due`}
          icon={RefreshCw}
        />
        <KpiCard
          title="Confidence Range"
          value={formatINR(forecast?.confidenceHighInr ?? 0)}
          subtitle={`Floor: ${formatINR(forecast?.confidenceLowInr ?? 0)}`}
          icon={Sparkles}
        />
        <KpiCard
          title="Pending Collections"
          value={formatINR(pendingCollections)}
          subtitle="Open ledger dues"
          icon={Wallet}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <ChartCard
          title="Historical Actuals vs Forecast Scenarios (INR)"
          description="Actuals (solid) vs Expected, High, and Low confidence projections"
          className="lg:col-span-7"
        >
          <div className="h-72">
            {chartData.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-[#84918D]">
                {loading ? "Loading forecast data…" : "No historical payment data available yet."}
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EEF2EA" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} />
                  <YAxis
                    tickFormatter={formatCompactInr}
                    tick={{ fontSize: 11, fill: "#84918D" }}
                    axisLine={false}
                    tickLine={false}
                    width={56}
                  />
                  <Tooltip formatter={(v) => [formatINR(Number(v ?? 0)), ""]} />
                  <Line type="monotone" dataKey="actual" name="Actual Historical" stroke="#202C2B" strokeWidth={2.5} dot={{ r: 3 }} />
                  <Area type="monotone" dataKey="bestCase" name="High Estimate" stroke="#27845C" strokeDasharray="4 4" fill="#E8F3EF" />
                  <Area type="monotone" dataKey="expected" name="Expected Forecast" stroke="#075B55" strokeDasharray="4 4" strokeWidth={2} fill="#DCECE5" />
                  <Line type="monotone" dataKey="conservative" name="Low Estimate" stroke="#84918D" strokeDasharray="3 3" strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </ChartCard>

        <ChartCard
          title="Branch Forecast Comparison (INR)"
          description="Next-month expected revenue by branch"
          className="lg:col-span-5"
        >
          <div className="h-72">
            {branchRows.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-[#84918D]">
                {loading ? "Loading branch comparison…" : "No branch revenue data available yet."}
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={branchRows} layout="vertical" margin={{ left: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#EEF2EA" />
                  <XAxis
                    type="number"
                    tickFormatter={formatCompactInr}
                    tick={{ fontSize: 11, fill: "#84918D" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis type="category" dataKey="branchName" width={120} tick={{ fontSize: 11, fill: "#202C2B" }} axisLine={false} tickLine={false} />
                  <Tooltip formatter={(v) => [formatINR(Number(v ?? 0)), "Forecasted"]} />
                  <Bar dataKey="forecastedRevenueInr" name="Next Month Forecast" fill="#075B55" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </ChartCard>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Forecast Drivers &amp; Data Notes</CardTitle>
          <CardDescription>Computed directly from your gym&apos;s PostgreSQL payment and membership records</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 text-xs">
          {forecast?.contributingFactors?.length ? (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {forecast.contributingFactors.map((factor, idx) => (
                <div key={idx} className="rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-3.5 text-[#202C2B]">
                  {factor}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[#84918D]">Record payments and memberships to generate detailed forecast drivers.</p>
          )}
          {forecast?.limitations && (
            <p className="rounded-lg border border-[#E4EAE5] bg-white p-3 text-[#647470]">
              <strong>Model Note:</strong> {forecast.limitations}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
