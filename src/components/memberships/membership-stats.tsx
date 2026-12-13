import React from "react";
import {
  AlertCircle,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  CreditCard,
  IndianRupee,
} from "lucide-react";
import { KpiCard } from "@/components/shared/kpi-card";
import { Member } from "@/types/gym";
import { formatINR } from "@/lib/format";

const TODAY = new Date("2026-12-11");

export function getRemainingDays(expiryIso: string): number {
  const d = new Date(expiryIso);
  if (Number.isNaN(d.getTime())) return 0;
  return Math.ceil((d.getTime() - TODAY.getTime()) / (1000 * 60 * 60 * 24));
}

export function MembershipStats({ members }: { members: Member[] }) {
  const total = members.length;
  const active = members.filter((m) => m.status === "Active" || m.status === "Expiring Soon").length;
  const expired = members.filter((m) => m.status === "Expired").length;
  const expiringWeek = members.filter((m) => {
    const rem = getRemainingDays(m.planEndDate);
    return rem >= 0 && rem <= 7 && m.status !== "Expired";
  }).length;
  const expiringMonth = members.filter((m) => {
    const rem = getRemainingDays(m.planEndDate);
    return rem >= 0 && rem <= 30 && m.status !== "Expired";
  }).length;
  const membershipRevenue = members.reduce((s, m) => s + m.totalPaid, 0);

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
      <KpiCard title="Total Memberships" value={total} delta="All records" deltaType="neutral" icon={CreditCard} />
      <KpiCard title="Active Memberships" value={active} delta="Healthy" icon={CheckCircle2} accent />
      <KpiCard title="Expired Memberships" value={expired} delta="Win-back" deltaType="down" icon={AlertCircle} />
      <KpiCard title="Expiring This Week" value={expiringWeek} delta="≤ 7 days" deltaType="neutral" icon={CalendarClock} />
      <KpiCard title="Expiring This Month" value={expiringMonth} delta="≤ 30 days" deltaType="neutral" icon={CalendarDays} />
      <KpiCard title="Membership Revenue" value={formatINR(membershipRevenue, true)} delta="+14.2%" icon={IndianRupee} accent />
    </div>
  );
}
