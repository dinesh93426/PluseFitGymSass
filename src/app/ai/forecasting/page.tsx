"use client";

import React, { useMemo, useState } from "react";
import { IndianRupee, LineChart as LineChartIcon, RefreshCw, TrendingUp, UserPlus, Wallet } from "lucide-react";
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
import { PageHeader } from "@/components/shared/page-header";
import { KpiCard } from "@/components/shared/kpi-card";
import { ChartCard } from "@/components/shared/chart-card";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { formatINR } from "@/lib/format";

const MONTHLY_SCENARIOS = [
  { label: "Oct '26", actual: 2235000, expected: null, bestCase: null, conservative: null },
  { label: "Nov '26", actual: 2340000, expected: null, bestCase: null, conservative: null },
  { label: "Dec '26", actual: 2485000, expected: 2540000, bestCase: 2620000, conservative: 2450000 },
  { label: "Jan '27", actual: null, expected: 2920000, bestCase: 3210000, conservative: 2680000 },
  { label: "Feb '27", actual: null, expected: 2780000, bestCase: 3040000, conservative: 2540000 },
  { label: "Mar '27", actual: null, expected: 3050000, bestCase: 3380000, conservative: 2790000 },
];

const QUARTERLY_SCENARIOS = [
  { label: "Q2 '26", actual: 5620000, expected: null, bestCase: null, conservative: null },
  { label: "Q3 '26", actual: 6310000, expected: null, bestCase: null, conservative: null },
  { label: "Q4 '26", actual: 7060000, expected: 7115000, bestCase: 7240000, conservative: 6980000 },
  { label: "Q1 '27 (Est)", actual: null, expected: 8750000, bestCase: 9630000, conservative: 8010000 },
  { label: "Q2 '27 (Est)", actual: null, expected: 9120000, bestCase: 10050000, conservative: 8340000 },
];

const YEARLY_SCENARIOS = [
  { label: "FY 24-25", actual: 21400000, expected: null, bestCase: null, conservative: null },
  { label: "FY 25-26", actual: 25800000, expected: null, bestCase: null, conservative: null },
  { label: "FY 26-27 (Est)", actual: 19200000, expected: 31800000, bestCase: 34900000, conservative: 29100000 },
  { label: "FY 27-28 (Est)", actual: null, expected: 37400000, bestCase: 41600000, conservative: 33900000 },
];

const REVENUE_STREAMS = [
  { stream: "Membership Renewals", q1Forecast: 1120000 },
  { stream: "New Member Joins", q1Forecast: 1180000 },
  { stream: "Personal Training", q1Forecast: 470000 },
  { stream: "Classes & Add-ons", q1Forecast: 150000 },
];

export default function RevenueForecastingPage() {
  const { filterByScope } = useTenantContext();
  const payments = useGymStore((s) => s.payments);
  const [horizon, setHorizon] = useState<"monthly" | "quarterly" | "yearly">("monthly");

  const pendingCollections = useMemo(
    () =>
      filterByScope(payments)
        .filter((p) => p.status === "Pending" || p.status === "Overdue" || p.status === "Partially Paid")
        .reduce((s, p) => s + (p.amount - (p.amountPaid ?? 0)), 0),
    [filterByScope, payments]
  );

  const chartData =
    horizon === "monthly" ? MONTHLY_SCENARIOS : horizon === "quarterly" ? QUARTERLY_SCENARIOS : YEARLY_SCENARIOS;

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Revenue Forecasting (Simulated)"
        description="Scenario modeling comparing historical actuals against Best-Case, Expected, and Conservative simulated projections."
        actions={
          <div className="flex rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-0.5 text-xs">
            {(["monthly", "quarterly", "yearly"] as const).map((h) => (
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
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#A8D5C8] bg-[#E8F3EF] px-4 py-2.5 text-xs text-[#075B55]">
        <span>
          <strong>Historical Actuals vs Simulated Forecasts:</strong> Solid charcoal line shows historical benchmark actuals; dashed lines represent simulated demo projections.
        </span>
        <Badge variant="warning">Demo Forecast</Badge>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <KpiCard title="Current Monthly Rev" value="₹24.85 L" delta="+11.4% MoM" deltaType="up" icon={IndianRupee} />
        <KpiCard title="Predicted Next Month" value="₹29.20 L" delta="Expected scenario" deltaType="up" icon={TrendingUp} accent />
        <KpiCard title="Predicted Quarterly" value="₹87.50 L" delta="Q1 '27 Est." icon={LineChartIcon} />
        <KpiCard title="Expected Renewals" value="₹11.20 L" subtitle="48 contracts due" icon={RefreshCw} />
        <KpiCard title="Expected New Members" value="₹11.80 L" subtitle="New Year surge" icon={UserPlus} />
        <KpiCard title="Pending Collections" value={formatINR(pendingCollections)} subtitle="Open ledger dues" icon={Wallet} />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <ChartCard
          title="Historical Actuals vs Forecast Scenarios (INR)"
          description="Actuals (solid) vs Expected, Best-Case, and Conservative simulated curves"
          className="lg:col-span-7"
        >
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EEF2EA" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} />
                <YAxis
                  tickFormatter={(v) => `₹${(v / 100000).toFixed(0)}L`}
                  tick={{ fontSize: 11, fill: "#84918D" }}
                  axisLine={false}
                  tickLine={false}
                  width={52}
                />
                <Tooltip formatter={(v) => [formatINR(Number(v ?? 0)), ""]} />
                <Line type="monotone" dataKey="actual" name="Actual Historical" stroke="#202C2B" strokeWidth={2.5} dot={{ r: 3 }} />
                <Area type="monotone" dataKey="bestCase" name="Best-Case (Sim)" stroke="#27845C" strokeDasharray="4 4" fill="#E8F3EF" />
                <Area type="monotone" dataKey="expected" name="Expected (Sim)" stroke="#075B55" strokeDasharray="4 4" strokeWidth={2} fill="#DCECE5" />
                <Line type="monotone" dataKey="conservative" name="Conservative (Sim)" stroke="#84918D" strokeDasharray="3 3" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        <ChartCard
          title="Projected Jan '27 Revenue Breakdown (Demo)"
          description="Expected contribution by revenue stream"
          className="lg:col-span-5"
        >
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={REVENUE_STREAMS} layout="vertical" margin={{ left: 10 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#EEF2EA" />
                <XAxis
                  type="number"
                  tickFormatter={(v) => `₹${(v / 100000).toFixed(0)}L`}
                  tick={{ fontSize: 11, fill: "#84918D" }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis type="category" dataKey="stream" width={135} tick={{ fontSize: 11, fill: "#202C2B" }} axisLine={false} tickLine={false} />
                <Tooltip formatter={(v) => [formatINR(Number(v ?? 0)), "Projected"]} />
                <Bar dataKey="q1Forecast" fill="#075B55" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Forecast Drivers &amp; Assumptions (Simulated)</CardTitle>
          <CardDescription>Key levers influencing the projected scenarios</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 md:grid-cols-5 text-xs">
          <div className="rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-3.5">
            <p className="font-semibold text-[#202C2B]">Membership Renewals</p>
            <p className="mt-1 text-[#84918D]">81% modeled renewal rate on 48 contracts expiring next 30 days.</p>
          </div>
          <div className="rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-3.5">
            <p className="font-semibold text-[#202C2B]">New Lead Conversions</p>
            <p className="mt-1 text-[#84918D]">Trial-to-member close velocity across Website, IG, and Walk-ins.</p>
          </div>
          <div className="rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-3.5">
            <p className="font-semibold text-[#202C2B]">Pending Payments</p>
            <p className="mt-1 text-[#84918D]">{formatINR(pendingCollections)} recoverable from open partial &amp; overdue dues.</p>
          </div>
          <div className="rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-3.5">
            <p className="font-semibold text-[#202C2B]">Cancellations Impact</p>
            <p className="mt-1 text-[#84918D]">Conservative curve models +4% churn if inactive outreach pauses.</p>
          </div>
          <div className="rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-3.5">
            <p className="font-semibold text-[#202C2B]">Seasonal Trends</p>
            <p className="mt-1 text-[#84918D]">January New Year fitness surge historically adds +18% inquiries.</p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
