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

export function getRemainingDays(expiryIso: string): number {
  if (!expiryIso) return 0;
  const trimmed = expiryIso.trim();
  const datePrefix = trimmed.slice(0, 10);
  let targetUtcMs: number;
  if (/^\d{4}-\d{2}-\d{2}$/.test(datePrefix)) {
    const [y, m, day] = datePrefix.split("-").map(Number);
    targetUtcMs = Date.UTC(y, m - 1, day);
  } else {
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) return 0;
    targetUtcMs = Date.UTC(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
  }
  const now = new Date();
  const todayUtcMs = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((targetUtcMs - todayUtcMs) / (1000 * 60 * 60 * 24));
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
  const membershipRevenue = members.reduce((sum, m) => {
    const billedFromHistory = (m.membershipHistory ?? []).reduce(
      (hSum, h) => hSum + Math.max(0, h.amountPaid ?? 0),
      0
    );
    if (billedFromHistory > 0) {
      const collectedForMember = m.totalPaid > 0 ? Math.min(m.totalPaid, billedFromHistory) : Math.max(0, billedFromHistory - (m.pendingDue ?? 0));
      return sum + collectedForMember;
    }
    return sum + Math.max(0, m.totalPaid ?? 0);
  }, 0);

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
      <KpiCard title="Total Memberships" value={total} delta="All records" deltaType="neutral" icon={CreditCard} />
      <KpiCard title="Active Memberships" value={active} delta="Healthy" icon={CheckCircle2} accent />
      <KpiCard title="Expired Memberships" value={expired} delta="Win-back" deltaType="down" icon={AlertCircle} />
      <KpiCard title="Expiring This Week" value={expiringWeek} delta="≤ 7 days" deltaType="neutral" icon={CalendarClock} />
      <KpiCard title="Expiring This Month" value={expiringMonth} delta="≤ 30 days" deltaType="neutral" icon={CalendarDays} />
      <KpiCard title="Membership Revenue" value={formatINR(membershipRevenue, true)} subtitle={`${active} active plans`} icon={IndianRupee} accent />
    </div>
  );
}
