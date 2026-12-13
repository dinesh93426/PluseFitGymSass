import React from "react";
import { CalendarDays, CreditCard, ScanLine, WalletCards } from "lucide-react";
import { KpiCard } from "@/components/shared/kpi-card";
import { AttendanceLog, Member } from "@/types/gym";
import { formatINR } from "@/lib/format";

export function MemberStats({
  member,
  attendanceLogs,
}: {
  member: Member;
  attendanceLogs: AttendanceLog[];
}) {
  const totalCheckIns =
    attendanceLogs.filter((a) => a.memberId === member.id && a.status === "Granted").length +
    member.visitsThisMonth * 3;

  const join = new Date(member.joinDate);
  const now = new Date("2026-12-11");
  const monthsTenured = Math.max(
    1,
    (now.getFullYear() - join.getFullYear()) * 12 + (now.getMonth() - join.getMonth())
  );

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <KpiCard
        title="Total Attendance"
        value={totalCheckIns}
        delta={`${member.visitsThisMonth} this mo`}
        subtitle="recorded visits"
        icon={ScanLine}
      />
      <KpiCard
        title="Membership Duration"
        value={`${monthsTenured} mo${monthsTenured > 1 ? "s" : ""}`}
        delta={member.membershipHistory.length > 1 ? "Renewed" : "First cycle"}
        deltaType="neutral"
        subtitle={`${member.membershipHistory.length} plan(s)`}
        icon={CalendarDays}
      />
      <KpiCard
        title="Total Payments"
        value={formatINR(member.totalPaid)}
        delta={member.paymentStatus ?? "Paid"}
        subtitle="lifetime value"
        icon={CreditCard}
        accent
      />
      <KpiCard
        title="Outstanding Balance"
        value={formatINR(member.pendingDue)}
        delta={member.pendingDue > 0 ? "Due now" : "Cleared"}
        deltaType={member.pendingDue > 0 ? "down" : "up"}
        subtitle={member.pendingDue > 0 ? "collect via UPI" : "zero balance"}
        icon={WalletCards}
      />
    </div>
  );
}
