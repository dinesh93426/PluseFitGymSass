"use client";

import React, { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  Clock,
  ScanLine,
  TrendingUp,
  User,
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { KpiCard } from "@/components/shared/kpi-card";
import { ChartCard } from "@/components/shared/chart-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { MembershipBadge } from "@/components/members/membership-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { formatDate, formatDateTime, getInitials } from "@/lib/format";
import { cn } from "@/lib/utils";
import { attendanceService } from "@/services/attendance.service";
import { toast } from "sonner";

const TODAY = new Date("2026-12-11");

export default function MemberAttendanceProfilePage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <div className="h-28 animate-pulse rounded-xl border border-[#E4EAE5] bg-white" />
          <div className="h-64 animate-pulse rounded-xl border border-[#E4EAE5] bg-white" />
        </div>
      }
    >
      <MemberAttendanceProfileContent />
    </Suspense>
  );
}

function MemberAttendanceProfileContent() {
  const params = useParams<{ id: string }>();
  const { getBranchName } = useTenantContext();

  const members = useGymStore((s) => s.members);
  const attendance = useGymStore((s) => s.attendance);
  const hydrateFromBackend = useGymStore((s) => s.hydrateFromBackend);
  const [isCheckingIn, setIsCheckingIn] = useState(false);

  const member = useMemo(
    () => members.find((m) => m.id === params.id) ?? null,
    [members, params.id]
  );

  if (!member) {
    return (
      <Card className="p-12 text-center space-y-3">
        <p className="text-base font-semibold text-[#202C2B]">Member attendance profile not found</p>
        <Link href="/attendance">
          <Button>Back to Attendance</Button>
        </Link>
      </Card>
    );
  }

  const handleCheckIn = async () => {
    setIsCheckingIn(true);
    try {
      await attendanceService.checkIn({
        memberId: member.id,
        branchId: member.branchId,
        method: "MANUAL_DESK",
        manualReason: "Manual check-in from member attendance profile",
      });
      await hydrateFromBackend();
      toast.success(`${member.fullName} checked in.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not check in member.");
    } finally {
      setIsCheckingIn(false);
    }
  };

  const memberLogs = attendance.filter((a) => a.memberId === member.id);
  const lastVisitDate = new Date(member.lastVisitDate);
  const daysAbsent = Number.isNaN(lastVisitDate.getTime())
    ? 0
    : Math.max(0, Math.floor((TODAY.getTime() - lastVisitDate.getTime()) / (1000 * 60 * 60 * 24)));

  const totalVisits = member.visitsThisMonth * 4 + memberLogs.filter((l) => l.status === "Granted").length;
  const avgPerWeek = (member.visitsThisMonth / 2).toFixed(1);

  const attendedDaysInDec = new Set(
    memberLogs
      .filter((l) => l.status === "Granted" && l.checkInTime.startsWith("2026-12-"))
      .map((l) => Number(l.checkInTime.slice(8, 10)))
  );
  if (member.lastVisitDate.startsWith("2026-12-")) {
    attendedDaysInDec.add(Number(member.lastVisitDate.slice(8, 10)));
  }

  const monthlyChart = [
    { month: "Jul", visits: Math.max(4, member.visitsThisMonth + 5) },
    { month: "Aug", visits: Math.max(5, member.visitsThisMonth + 7) },
    { month: "Sep", visits: Math.max(4, member.visitsThisMonth + 4) },
    { month: "Oct", visits: Math.max(6, member.visitsThisMonth + 8) },
    { month: "Nov", visits: Math.max(3, member.visitsThisMonth + 3) },
    { month: "Dec", visits: member.visitsThisMonth },
  ];

  const inactivityBadge =
    daysAbsent >= 30
      ? "Absent 30+ Days"
      : daysAbsent >= 15
        ? "Absent 15+ Days"
        : daysAbsent >= 7
          ? "Absent 7+ Days"
          : null;

  return (
    <div className="space-y-6">
      <Link
        href="/attendance"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#84918D] hover:text-[#202C2B]"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Attendance
      </Link>

      {/* Header */}
      <div className="flex flex-col gap-4 rounded-xl border border-[#E4EAE5] bg-white p-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-4">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#075B55] text-lg font-bold text-white">
            {getInitials(member.fullName)}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold text-[#202C2B]">{member.fullName}</h1>
              <span className="font-mono text-xs text-[#84918D]">{member.memberCode}</span>
              <MembershipBadge status={member.status} />
              {inactivityBadge && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#F9EBEB] px-2.5 py-0.5 text-[11px] font-semibold text-[#D96C6C]">
                  <AlertTriangle className="h-3 w-3" />
                  {inactivityBadge}
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-[#84918D]">
              {member.currentPlanName} · {getBranchName(member.branchId)} · {member.phone}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/members/${member.id}`}>
            <Button size="sm" variant="outline">
              <User className="h-3.5 w-3.5" />
              Full Member Profile
            </Button>
          </Link>
          <Button
            size="sm"
            onClick={() => void handleCheckIn()}
            disabled={isCheckingIn}
          >
            <ScanLine className="h-3.5 w-3.5" />
            {isCheckingIn ? "Checking In..." : "Check In Now"}
          </Button>
        </div>
      </div>

      {/* 5 Core Attendance Stats */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <KpiCard title="Total Visits" value={totalVisits} icon={ScanLine} accent />
        <KpiCard title="This Month" value={member.visitsThisMonth} subtitle="Dec 2026" icon={Calendar} />
        <KpiCard title="Avg Visits / Week" value={avgPerWeek} icon={TrendingUp} />
        <KpiCard
          title="Last Visited"
          value={formatDate(member.lastVisitDate)}
          delta={daysAbsent > 0 ? `${daysAbsent}d ago` : "Today"}
          deltaType={daysAbsent >= 7 ? "down" : "up"}
          icon={Clock}
        />
        <KpiCard title="Avg Workout Duration" value="72 min" subtitle="consistent" icon={Clock} />
      </div>

      {/* Calendar + Monthly Chart */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle>December 2026 Attendance Calendar</CardTitle>
            <CardDescription>Green = Attended · Grey = Absent / Rest Day</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-semibold text-[#84918D] mb-2">
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
                <div key={d}>{d}</div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              <div />
              <div />
              {Array.from({ length: 31 }, (_, i) => i + 1).map((day) => {
                const attended = attendedDaysInDec.has(day);
                const past = day <= 11;
                return (
                  <div
                    key={day}
                    className={cn(
                      "flex h-10 items-center justify-center rounded-lg border text-xs font-semibold tabular-nums",
                      attended
                        ? "border-[#A8D5C8] bg-[#E8F3EF] text-[#27845C]"
                        : past
                          ? "border-[#E4EAE5] bg-[#EEF2EA] text-[#84918D]"
                          : "border-[#EEF2EA] bg-white text-[#D6E1DA]"
                    )}
                  >
                    {day}
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>

        <ChartCard
          title="Monthly Attendance Trend"
          description="Visits per month over the last 6 months"
          className="lg:col-span-6"
        >
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyChart}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EEF2EA" />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} width={32} />
                <Tooltip />
                <Bar dataKey="visits" name="Visits" fill="#075B55" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
      </div>

      {/* Recent Attendance History */}
      <Card>
        <CardHeader>
          <CardTitle>Recent Check-In History ({memberLogs.length})</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-xs">
          {memberLogs.length === 0 ? (
            <p className="text-[#84918D]">No individual check-in logs recorded in this session.</p>
          ) : (
            memberLogs.map((l) => (
              <div key={l.id} className="flex items-center justify-between rounded-lg border border-[#E4EAE5] p-3">
                <div>
                  <p className="font-mono font-semibold text-[#202C2B]">{formatDateTime(l.checkInTime)}</p>
                  <p className="text-[#84918D]">
                    {l.method} {l.checkOutTime ? `· Checked out ${formatDateTime(l.checkOutTime)}` : "· Currently inside"}
                  </p>
                </div>
                <StatusBadge status={l.status} />
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
