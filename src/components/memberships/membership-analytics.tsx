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
import { formatINR, getLocalYmd } from "@/lib/format";

export function MembershipAnalytics({
  plans,
  members,
}: {
  plans: MembershipPlan[];
  members: Member[];
}) {
  const currentMonthKey = getLocalYmd().slice(0, 7);

  const subscriberCounts = useMemo(() => {
    const map = new Map<string, number>();
    members.forEach((m) => {
      if (!m.currentPlanId || m.status === "Expired") return;
      map.set(m.currentPlanId, (map.get(m.currentPlanId) ?? 0) + 1);
    });
    return map;
  }, [members]);

  const enrichedPlans = useMemo(
    () =>
      plans.map((p) => {
        const liveCount = subscriberCounts.get(p.id) ?? 0;
        const subscribers = liveCount > 0 ? liveCount : p.activeSubscribers;
        return { ...p, liveSubscribers: subscribers };
      }),
    [plans, subscriberCounts]
  );

  const avgValue = useMemo(() => {
    if (!enrichedPlans.length) return 0;
    const total = enrichedPlans.reduce((s, p) => s + p.priceInr * p.liveSubscribers, 0);
    const subs = enrichedPlans.reduce((s, p) => s + p.liveSubscribers, 0) || 1;
    return Math.round(total / subs);
  }, [enrichedPlans]);

  const revenueByPlan = useMemo(
    () =>
      enrichedPlans.map((p) => ({
        name: p.name.split(" ").slice(0, 2).join(" "),
        revenue: p.priceInr * p.liveSubscribers,
        subscribers: p.liveSubscribers,
      })),
    [enrichedPlans]
  );

  const soldThisMonth = useMemo(() => {
    let count = 0;
    members.forEach((m) => {
      const history = m.membershipHistory ?? [];
      history.forEach((h) => {
        if (h.startDate?.startsWith(currentMonthKey)) count += 1;
      });
    });
    return count;
  }, [members, currentMonthKey]);

  const renewalRate = useMemo(() => {
    if (!members.length) return 0;
    const multi = members.filter((m) => m.membershipHistory.length > 1).length;
    return Math.round((multi / members.length) * 100);
  }, [members]);

  const churnRate = useMemo(() => {
    if (!members.length) return 0;
    const expired = members.filter((m) => m.status === "Expired").length;
    return Math.round((expired / members.length) * 1000) / 10;
  }, [members]);

  const sixMonthSeries = useMemo(() => {
    const now = new Date();
    const buckets = Array.from({ length: 6 }, (_, idx) => {
      const d = new Date(now.getFullYear(), now.getMonth() - 5 + idx, 1);
      const y = d.getFullYear();
      const m = d.getMonth() + 1;
      return {
        monthKey: `${y}-${String(m).padStart(2, "0")}`,
        month: d.toLocaleDateString("en", { month: "short" }),
        endOfMonthKey: `${y}-${String(m).padStart(2, "0")}-31`,
        newSold: 0,
        renewed: 0,
        active: 0,
        newJoins: 0,
      };
    });
    const map = new Map(buckets.map((b) => [b.monthKey, b]));
    members.forEach((m) => {
      const joinKey = m.joinDate?.slice(0, 7);
      if (joinKey && map.has(joinKey)) {
        map.get(joinKey)!.newJoins += 1;
      }
      const history = [...(m.membershipHistory ?? [])].sort((a, b) =>
        a.startDate.localeCompare(b.startDate)
      );
      history.forEach((h, idx) => {
        const key = h.startDate?.slice(0, 7);
        const bucket = key ? map.get(key) : undefined;
        if (bucket) {
          if (idx === 0) bucket.newSold += 1;
          else bucket.renewed += 1;
        }
      });
      buckets.forEach((b) => {
        const wasActive = history.some(
          (h) =>
            h.startDate <= b.endOfMonthKey &&
            h.endDate >= `${b.monthKey}-01` &&
            h.status !== "Transferred"
        );
        if (wasActive) b.active += 1;
      });
    });
    return buckets;
  }, [members]);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard title="Memberships Sold (This Mo)" value={soldThisMonth} subtitle="started this month" icon={Users} accent />
        <KpiCard title="Renewal Rate" value={`${renewalRate}%`} subtitle="repeat cycles" icon={RefreshCw} />
        <KpiCard title="Expiry / Churn Rate" value={`${churnRate}%`} subtitle="expired share" icon={TrendingDown} />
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
              <BarChart data={sixMonthSeries}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EEF2EA" />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} width={32} />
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
            {enrichedPlans.map((p) => {
              const maxSubs = Math.max(...enrichedPlans.map((x) => x.liveSubscribers), 1);
              const pct = Math.round((p.liveSubscribers / maxSubs) * 100);
              return (
                <div key={p.id} className="space-y-1 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-[#202C2B] flex items-center gap-1.5">
                      <Award className="h-3.5 w-3.5 text-[#075B55]" />
                      {p.name}
                    </span>
                    <span className="font-mono text-[#84918D] tabular-nums">
                      {p.liveSubscribers} ({formatINR(p.priceInr)})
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
              <LineChart data={sixMonthSeries}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EEF2EA" />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} width={38} />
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
