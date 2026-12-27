"use client";

import React, { useMemo } from "react";
import { Award, IndianRupee, RefreshCw, TrendingDown, Users } from "lucide-react";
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
import { MembershipPlan, Member } from "@/types/gym";
import { MEMBERSHIP_GROWTH_DATA } from "@/data/engagement-fitness-ai";
import { formatINR } from "@/lib/format";

const NEW_VS_RENEWED = [
  { month: "Jul", newSold: 46, renewed: 28 },
  { month: "Aug", newSold: 51, renewed: 31 },
  { month: "Sep", newSold: 44, renewed: 35 },
  { month: "Oct", newSold: 38, renewed: 30 },
  { month: "Nov", newSold: 34, renewed: 30 },
  { month: "Dec", newSold: 36, renewed: 42 },
];

export function MembershipAnalytics({
  plans,
  members,
}: {
  plans: MembershipPlan[];
  members: Member[];
}) {
  const avgValue = useMemo(() => {
    if (!plans.length) return 0;
    const total = plans.reduce((s, p) => s + p.priceInr * p.activeSubscribers, 0);
    const subs = plans.reduce((s, p) => s + p.activeSubscribers, 0) || 1;
    return Math.round(total / subs);
  }, [plans]);

  const revenueByPlan = useMemo(
    () =>
      plans.map((p) => ({
        name: p.name.split(" ").slice(0, 2).join(" "),
        revenue: p.priceInr * p.activeSubscribers,
        subscribers: p.activeSubscribers,
      })),
    [plans]
  );

  const renewalRate = useMemo(() => {
    const multi = members.filter((m) => m.membershipHistory.length > 1).length;
    return members.length ? Math.round((multi / members.length) * 100 + 48) : 81;
  }, [members]);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard title="Monthly Memberships Sold" value={78} delta="+14.7%" icon={Users} accent />
        <KpiCard title="Renewal Rate" value={`${Math.min(94, renewalRate)}%`} delta="+4.2%" icon={RefreshCw} />
        <KpiCard title="Expiry / Churn Rate" value="6.8%" delta="-1.9%" icon={TrendingDown} />
        <KpiCard title="Avg Membership Value" value={formatINR(avgValue)} delta="Blended ARPM" deltaType="neutral" icon={IndianRupee} />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <ChartCard
          title="Revenue by Membership Plan (INR)"
          description="Cumulative subscription revenue generated across plan tiers"
          className="lg:col-span-6"
        >
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={revenueByPlan}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EEF2EA" />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={(v) => formatINR(Number(v))} tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} width={66} />
                <Tooltip formatter={(v) => [formatINR(Number(v ?? 0)), "Revenue"]} />
                <Bar dataKey="revenue" fill="#075B55" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        <ChartCard
          title="New vs Renewed Memberships"
          description="Monthly acquisition vs existing member renewals"
          className="lg:col-span-6"
        >
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={NEW_VS_RENEWED}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EEF2EA" />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} width={32} />
                <Tooltip />
                <Bar dataKey="newSold" name="New Memberships" fill="#202C2B" radius={[4, 4, 0, 0]} />
                <Bar dataKey="renewed" name="Renewed" fill="#075B55" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <ChartCard
          title="Plan Popularity (Active Subscribers)"
          description="Current subscriber count per plan"
          className="lg:col-span-5"
        >
          <div className="space-y-3 pt-1">
            {plans.map((p) => {
              const maxSubs = Math.max(...plans.map((x) => x.activeSubscribers), 1);
              const pct = Math.round((p.activeSubscribers / maxSubs) * 100);
              return (
                <div key={p.id} className="space-y-1 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-[#202C2B] flex items-center gap-1.5">
                      <Award className="h-3.5 w-3.5 text-[#075B55]" />
                      {p.name}
                    </span>
                    <span className="font-mono text-[#84918D] tabular-nums">
                      {p.activeSubscribers} ({formatINR(p.priceInr)})
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[#EEF2EA]">
                    <div className="h-full rounded-full bg-[#202C2B]" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </ChartCard>

        <ChartCard
          title="6-Month Active Membership Growth"
          description="Net active subscriber trajectory"
          className="lg:col-span-7"
        >
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={MEMBERSHIP_GROWTH_DATA}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EEF2EA" />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} width={38} />
                <Tooltip />
                <Line type="monotone" dataKey="active" name="Active Subscribers" stroke="#075B55" strokeWidth={2.5} dot={{ r: 3 }} />
                <Line type="monotone" dataKey="newJoins" name="Monthly Additions" stroke="#27845C" strokeWidth={2} dot={{ r: 2.5 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
      </div>
    </div>
  );
}
