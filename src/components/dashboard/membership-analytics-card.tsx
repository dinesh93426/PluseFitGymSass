"use client";

import React from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { ChartCard } from "@/components/shared/chart-card";
import { MembershipPlan, Member } from "@/types/gym";
import { getLocalYmd } from "@/lib/format";

const DIST_COLORS = ["#10B981", "#22D3EE", "#059669", "#6EE7B7", "#A5F3FC"];

export function MembershipAnalyticsCard({
  members,
  plans,
}: {
  members: Member[];
  plans: MembershipPlan[];
}) {
  const activeCount = members.filter((m) => m.status === "Active").length;
  const expiredCount = members.filter((m) => m.status === "Expired").length;
  const renewingCount = members.filter((m) => m.status === "Expiring Soon").length;
  const currentMonthPrefix = getLocalYmd().slice(0, 7);
  const newCount = members.filter((m) => m.joinDate?.startsWith(currentMonthPrefix)).length;

  const liveCountsByPlan = new Map<string, number>();
  members.forEach((m) => {
    if (!m.currentPlanId || m.status === "Expired") return;
    liveCountsByPlan.set(m.currentPlanId, (liveCountsByPlan.get(m.currentPlanId) ?? 0) + 1);
  });
  const distribution = plans.map((p) => {
    const live = liveCountsByPlan.get(p.id) ?? 0;
    return {
      name: p.name,
      value: live > 0 ? live : p.activeSubscribers,
    };
  });

  return (
    <ChartCard
      title="Membership Analytics"
      description="Plan distribution & renewal health"
      className="dashboard-membership-card xl:col-span-4"
      rightSlot={
        <Link
          href="/memberships"
          className="inline-flex items-center gap-0.5 text-xs font-medium text-[#075B55] hover:underline"
        >
          Plans <ArrowUpRight className="h-3.5 w-3.5" />
        </Link>
      }
    >
      <div className="dashboard-membership-stats grid grid-cols-2 gap-2.5 mb-3">
        <div className="rounded-xl border border-[#DCECE5] bg-[#E8F3EF] px-2.5 py-2">
          <p className="text-[10px] font-medium text-[#27845C]">Active</p>
          <p className="mt-0.5 text-base font-bold text-[#202C2B] tabular-nums">{activeCount}</p>
        </div>
        <div className="rounded-xl border border-[#D96C6C]/30 bg-[#D96C6C]/10 px-2.5 py-2">
          <p className="text-[10px] font-medium text-[#A43A3A]">Expired</p>
          <p className="mt-0.5 text-base font-bold text-[#202C2B] tabular-nums">{expiredCount}</p>
        </div>
        <div className="rounded-xl border border-[#F2D77A] bg-[#F2D77A]/25 px-2.5 py-2">
          <p className="text-[10px] font-medium text-[#7A5E0B]">Renewing</p>
          <p className="mt-0.5 text-base font-bold text-[#202C2B] tabular-nums">{renewingCount}</p>
        </div>
        <div className="rounded-xl border border-[#DCECE5] bg-[#DCECE5]/70 px-2.5 py-2">
          <p className="text-[10px] font-medium text-[#075B55]">New This Mo</p>
          <p className="mt-0.5 text-base font-bold text-[#202C2B] tabular-nums">{newCount}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 items-center gap-3 sm:grid-cols-12">
        <div className="h-44 sm:col-span-6">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={distribution}
                dataKey="value"
                nameKey="name"
                innerRadius={48}
                outerRadius={74}
                paddingAngle={3}
              >
                {distribution.map((_, idx) => (
                  <Cell key={idx} fill={DIST_COLORS[idx % DIST_COLORS.length]} />
                ))}
              </Pie>
              <Tooltip contentStyle={{ borderRadius: "12px", border: "1px solid #E5EAEA", fontSize: "12px" }} />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <div className="space-y-2 sm:col-span-6">
          {distribution.map((item, idx) => (
            <div key={item.name} className="flex items-center gap-2 text-xs">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: DIST_COLORS[idx % DIST_COLORS.length] }}
              />
              <span className="text-[#84918D]">{item.name}</span>
              <span className="ml-auto font-semibold text-[#202C2B] tabular-nums">{item.value}</span>
            </div>
          ))}
        </div>
      </div>
    </ChartCard>
  );
}
