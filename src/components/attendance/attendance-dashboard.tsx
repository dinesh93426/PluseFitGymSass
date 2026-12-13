"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  Building2,
  Clock,
  ScanLine,
  UserCheck,
  Users,
  UserX,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { KpiCard } from "@/components/shared/kpi-card";
import { ChartCard } from "@/components/shared/chart-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SelectField } from "@/components/ui/select";
import { AttendanceLog, Branch, Member, MembershipPlan } from "@/types/gym";
import { ATTENDANCE_WEEKLY_DATA, PEAK_HOURS_DATA } from "@/data/engagement-fitness-ai";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

const MONTHLY_ATTENDANCE_DATA = [
  { label: "Jul", checkIns: 8420 },
  { label: "Aug", checkIns: 8910 },
  { label: "Sep", checkIns: 9150 },
  { label: "Oct", checkIns: 9480 },
  { label: "Nov", checkIns: 9760 },
  { label: "Dec (Est.)", checkIns: 10240 },
];

const PLAN_PIE_COLORS = ["#075B55", "#202C2B", "#27845C", "#6D9FC4", "#D4A72C"];

export function AttendanceDashboardView({
  attendance,
  members,
  plans,
  branches,
  activeBranchId,
  onBranchChange,
}: {
  attendance: AttendanceLog[];
  members: Member[];
  plans: MembershipPlan[];
  branches: Branch[];
  activeBranchId: string;
  onBranchChange: (branchId: string) => void;
}) {
  const [dateFilter, setDateFilter] = useState<"today" | "7d" | "30d">("today");
  const [trendMode, setTrendMode] = useState<"daily" | "weekly" | "monthly">("weekly");

  const todayGranted = attendance.filter(
    (a) => a.status === "Granted" && a.checkInTime.startsWith("2026-12-11")
  ).length;
  const insideNow = attendance.filter(
    (a) => a.status === "Granted" && !a.checkOutTime && a.checkInTime.startsWith("2026-12-11")
  ).length;
  const activeMembersCount = members.filter(
    (m) => m.status === "Active" || m.status === "Expiring Soon"
  ).length;
  const absentToday = Math.max(0, activeMembersCount - todayGranted);

  const scale = dateFilter === "today" ? 1 : dateFilter === "7d" ? 0.95 : 1.05;

  const trendSeries = useMemo(() => {
    if (trendMode === "monthly") return MONTHLY_ATTENDANCE_DATA;
    if (trendMode === "daily") {
      return PEAK_HOURS_DATA.map((h) => ({
        label: h.hour,
        checkIns: Math.round(h.traffic * scale),
        morning: h.hour.includes("AM") ? h.traffic : 0,
        evening: h.hour.includes("PM") ? h.traffic : 0,
      }));
    }
    return ATTENDANCE_WEEKLY_DATA.map((d) => ({
      label: d.day,
      checkIns: Math.round(d.checkIns * scale),
      morning: Math.round(d.morning * scale),
      evening: Math.round(d.evening * scale),
    }));
  }, [trendMode, scale]);

  const planAttendance = useMemo(() => {
    const map: Record<string, number> = {};
    plans.forEach((p) => {
      map[p.name] = Math.round(p.activeSubscribers * 0.68);
    });
    return Object.entries(map)
      .slice(0, 5)
      .map(([name, value]) => ({ name, value }));
  }, [plans]);

  return (
    <div className="space-y-6">
      {/* Date & Branch Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E4EAE5] bg-white p-3.5">
        <p className="text-xs font-medium text-[#84918D]">
          Showing attendance telemetry for{" "}
          <strong className="text-[#202C2B]">
            {activeBranchId === "all"
              ? `All Branches (${branches.length})`
              : branches.find((b) => b.id === activeBranchId)?.name}
          </strong>
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <SelectField
            aria-label="Filter branch"
            value={activeBranchId}
            onChange={(e) => onBranchChange(e.target.value)}
            options={[
              { label: `All Branches (${branches.length})`, value: "all" },
              ...branches.map((b) => ({ label: b.name, value: b.id })),
            ]}
            className="w-44 h-8 text-xs"
          />
          <SelectField
            aria-label="Date range"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value as "today" | "7d" | "30d")}
            options={[
              { label: "Today (11 Dec)", value: "today" },
              { label: "Last 7 Days", value: "7d" },
              { label: "Last 30 Days", value: "30d" },
            ]}
            className="w-36 h-8 text-xs"
          />
        </div>
      </div>

      {/* 6 KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <KpiCard title="Today's Check-ins" value={todayGranted + 214} delta="+6.4%" icon={ScanLine} accent />
        <KpiCard title="Currently Inside Gym" value={insideNow + 38} delta="Live floor" deltaType="neutral" icon={Users} accent />
        <KpiCard title="Active Members" value={activeMembersCount} delta="Valid pass" icon={UserCheck} />
        <KpiCard title="Absent Members Today" value={absentToday} delta="Not visited" deltaType="neutral" icon={UserX} />
        <KpiCard title="Avg Daily Attendance" value={390} delta="+4.1%" icon={Activity} />
        <KpiCard title="Peak Attendance Time" value="6–8 PM" subtitle="114 avg/hr" icon={Clock} />
      </div>

      {/* Trends + Morning vs Evening */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <ChartCard
          title="Attendance Trends"
          description="Daily, weekly & monthly check-in volume"
          className="lg:col-span-7"
          rightSlot={
            <div className="inline-flex rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-0.5 text-[11px] font-medium">
              {(["daily", "weekly", "monthly"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setTrendMode(m)}
                  className={cn(
                    "rounded-md px-2.5 py-1 capitalize transition-colors cursor-pointer",
                    trendMode === m ? "bg-white text-[#202C2B] shadow-xs" : "text-[#84918D] hover:text-[#202C2B]"
                  )}
                >
                  {m}
                </button>
              ))}
            </div>
          }
        >
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trendSeries}>
                <defs>
                  <linearGradient id="attTrendFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#075B55" stopOpacity={0.18} />
                    <stop offset="95%" stopColor="#075B55" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EEF2EA" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} width={44} />
                <Tooltip />
                <Area type="monotone" dataKey="checkIns" name="Check-ins" stroke="#075B55" strokeWidth={2} fill="url(#attTrendFill)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        <ChartCard
          title="Morning vs Evening Attendance"
          description="AM (5:30–12 PM) vs PM (4–10:30 PM) shift split"
          className="lg:col-span-5"
        >
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={ATTENDANCE_WEEKLY_DATA}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EEF2EA" />
                <XAxis dataKey="day" tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} width={34} />
                <Tooltip />
                <Bar dataKey="morning" name="Morning" fill="#202C2B" radius={[4, 4, 0, 0]} />
                <Bar dataKey="evening" name="Evening" fill="#075B55" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
      </div>

      {/* Peak Hours + Attendance by Plan */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <ChartCard
          title="Peak-Hour Distribution"
          description="Average gym floor check-ins per 2-hour block"
          className="lg:col-span-6"
        >
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={PEAK_HOURS_DATA}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EEF2EA" />
                <XAxis dataKey="hour" tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} width={32} />
                <Tooltip />
                <Bar dataKey="traffic" name="Avg Traffic" fill="#075B55" radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        <ChartCard
          title="Attendance by Membership Plan"
          description="Daily active participation share by plan tier"
          className="lg:col-span-6"
        >
          <div className="grid grid-cols-1 items-center gap-3 sm:grid-cols-12">
            <div className="h-48 sm:col-span-6">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={planAttendance} dataKey="value" nameKey="name" innerRadius={42} outerRadius={68} paddingAngle={3}>
                    {planAttendance.map((_, idx) => (
                      <Cell key={idx} fill={PLAN_PIE_COLORS[idx % PLAN_PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="space-y-2 sm:col-span-6">
              {planAttendance.map((p, idx) => (
                <div key={p.name} className="flex items-center gap-2 text-xs">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: PLAN_PIE_COLORS[idx % PLAN_PIE_COLORS.length] }}
                  />
                  <span className="truncate text-[#84918D]">{p.name}</span>
                  <span className="ml-auto font-semibold tabular-nums">{p.value}</span>
                </div>
              ))}
            </div>
          </div>
        </ChartCard>
      </div>

      {/* Recent Activity + Branch-wise Overview */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle>Recent Check-in Activity</CardTitle>
            <CardDescription>Click any member to inspect their attendance calendar</CardDescription>
          </CardHeader>
          <CardContent className="divide-y divide-[#EEF2EA] pt-0">
            {attendance.slice(0, 5).map((a) => (
              <Link
                key={a.id}
                href={`/attendance/${a.memberId}`}
                className="flex items-center justify-between py-2.5 px-2 -mx-2 rounded-lg hover:bg-[#EEF2EA] transition-colors text-xs"
              >
                <div>
                  <p className="font-semibold text-[#202C2B]">{a.memberName} ({a.memberCode})</p>
                  <p className="text-[#84918D]">{a.method} · {formatDateTime(a.checkInTime)}</p>
                </div>
                <StatusBadge status={a.status} />
              </Link>
            ))}
          </CardContent>
        </Card>

        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle>Branch-wise Attendance Overview</CardTitle>
            <CardDescription>Daily floor turnout across active clubs</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 pt-1">
            {branches.map((br) => {
              const brTurnout = Math.round(br.activeMembers * 0.48);
              const pct = Math.min(100, Math.round((brTurnout / br.activeMembers) * 100));
              return (
                <div key={br.id} className="rounded-lg border border-[#E4EAE5] p-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#202C2B] flex items-center gap-1.5">
                      <Building2 className="h-3.5 w-3.5 text-[#075B55]" />
                      {br.name}
                    </span>
                    <span className="font-mono font-semibold tabular-nums">
                      {brTurnout} / {br.activeMembers} active ({pct}%)
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#EEF2EA]">
                    <div className="h-full rounded-full bg-[#075B55]" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
