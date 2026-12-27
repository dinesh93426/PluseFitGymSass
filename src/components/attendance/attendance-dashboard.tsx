"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  Building2,
  Clock,
  Fingerprint,
  RefreshCw,
  ScanFace,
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
import { AttendanceLog, Branch, Member } from "@/types/gym";
import { attendanceService, type AttendanceDashboardData } from "@/services/attendance.service";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

function getDateRange(range: "today" | "7d" | "30d") {
  const now = new Date();
  const from = new Date(now);
  from.setHours(0, 0, 0, 0);
  from.setDate(from.getDate() - (range === "today" ? 0 : range === "7d" ? 6 : 29));
  return { dateFrom: from.toISOString(), dateTo: now.toISOString() };
}

export function AttendanceDashboardView({
  attendance,
  members,
  branches,
  activeBranchId,
  onBranchChange,
}: {
  attendance: AttendanceLog[];
  members: Member[];
  branches: Branch[];
  activeBranchId: string;
  onBranchChange: (branchId: string) => void;
}) {
  const [dateFilter, setDateFilter] = useState<"today" | "7d" | "30d">("today");
  const [trendMode, setTrendMode] = useState<"daily" | "weekly" | "monthly">("weekly");
  const [dashboard, setDashboard] = useState<AttendanceDashboardData | null>(null);
  const [dashboardError, setDashboardError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const activeMembersCount = members.filter(
    (m) => m.status === "Active" || m.status === "Expiring Soon"
  ).length;
  const rangeDays = dateFilter === "today" ? 1 : dateFilter === "7d" ? 7 : 30;

  useEffect(() => {
    let active = true;
    const loadDashboard = async () => {
      try {
        const range = getDateRange(dateFilter);
        const result = await attendanceService.getDashboard({
          branchId: activeBranchId === "all" ? undefined : activeBranchId,
          ...range,
        });
        if (active) {
          setDashboard(result);
          setDashboardError(null);
        }
      } catch (error) {
        if (active) {
          setDashboardError(error instanceof Error ? error.message : "Could not load attendance data");
        }
      } finally {
        if (active) setIsLoading(false);
      }
    };

    void loadDashboard();
    const intervalId = window.setInterval(() => void loadDashboard(), 30000);
    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, [activeBranchId, dateFilter]);

  const trendSeries = useMemo(() => {
    if (!dashboard) return [];
    if (trendMode === "daily") {
      return dashboard.dailyAttendanceTrends.map((d) => ({
        label: d.date,
        checkIns: d.checkIns,
      }));
    }
    if (trendMode === "monthly") {
      return dashboard.monthlyAttendanceTrends.map((d) => ({
        label: d.month,
        checkIns: d.checkIns,
      }));
    }
    return dashboard.weeklyAttendanceTrends.map((d) => ({
      label: d.weekStart,
      checkIns: d.checkIns,
    }));
  }, [dashboard, trendMode]);

  const branchAttendance = useMemo(() => {
    if (!dashboard) return [];
    const byId = new Map(dashboard.branchWiseAttendance.map((branch) => [branch.branchId, branch.checkIns]));
    return branches
      .filter((branch) => activeBranchId === "all" || branch.id === activeBranchId)
      .map((branch) => ({ name: branch.name, checkIns: byId.get(branch.id) ?? 0 }));
  }, [activeBranchId, branches, dashboard]);
  const maxBranchCheckIns = Math.max(0, ...branchAttendance.map((branch) => branch.checkIns));
  const peakHour = dashboard?.peakAttendanceHours[0];
  const peakHourLabel = peakHour
    ? new Date(2000, 0, 1, peakHour.hour).toLocaleTimeString("en-IN", {
        hour: "numeric",
        hour12: true,
      })
    : "—";
  const avgDailyAttendance = dashboard
    ? Math.round(
        dashboard.dailyAttendanceTrends.reduce((sum, day) => sum + day.checkIns, 0) / rangeDays
      )
    : null;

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
              { label: `Today (${new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short" })})`, value: "today" },
              { label: "Last 7 Days", value: "7d" },
              { label: "Last 30 Days", value: "30d" },
            ]}
            className="w-36 h-8 text-xs"
          />
        </div>
      </div>

      {/* 8 KPI Cards (including Dual Biometric Attendance) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard title="Total Attendance Today" value={dashboard?.todayTotalCheckIns ?? "—"} icon={ScanLine} accent />
        <KpiCard
          title="Fingerprint Attendance"
          value={dashboard?.fingerprintCheckInsToday ?? "—"}
          delta="Biometric scans today"
          icon={Fingerprint}
        />
        <KpiCard
          title="Face Recognition Attendance"
          value={dashboard?.faceRecognitionCheckInsToday ?? "—"}
          delta="Liveness verified today"
          icon={ScanFace}
        />
        <KpiCard title="Currently Checked-In" value={dashboard?.currentlyCheckedInMembers ?? "—"} deltaType="neutral" icon={Users} accent />
        <KpiCard title="Active Members" value={isLoading && !dashboard ? "—" : activeMembersCount} delta="Valid membership" icon={UserCheck} />
        <KpiCard
          title="Absent Members Today"
          value={dashboard ? Math.max(0, activeMembersCount - dashboard.uniqueMembersVisitedToday) : "—"}
          deltaType="neutral"
          icon={UserX}
        />
        <KpiCard title={`Avg Daily Attendance (${rangeDays}d)`} value={avgDailyAttendance ?? "—"} icon={Activity} />
        <KpiCard title="Peak Attendance Time" value={peakHourLabel} subtitle={peakHour ? `${peakHour.checkIns} check-ins in range` : "No recorded check-ins"} icon={Clock} />
      </div>

      {dashboardError && (
        <Card className="flex items-center gap-2 p-4 text-xs text-[#D96C6C]">
          <RefreshCw className="h-4 w-4 shrink-0" />
          <span>Live attendance data could not be loaded: {dashboardError}</span>
        </Card>
      )}

      {/* Trends + Hourly Distribution */}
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
          {trendSeries.length > 0 ? (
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
          ) : (
            <p className="py-16 text-center text-xs text-[#84918D]">
              {isLoading ? "Loading attendance history…" : "No attendance records in this date range."}
            </p>
          )}
        </ChartCard>

        <ChartCard
          title="Check-ins by Hour"
          description="Distribution from recorded check-ins in the selected range"
          className="lg:col-span-5"
        >
          {dashboard && dashboard.peakAttendanceHours.length > 0 ? (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={[...dashboard.peakAttendanceHours].sort((a, b) => a.hour - b.hour)}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EEF2EA" />
                  <XAxis dataKey="label" tick={{ fontSize: 10, fill: "#84918D" }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} width={34} />
                  <Tooltip />
                  <Bar dataKey="checkIns" name="Check-ins" fill="#075B55" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="py-16 text-center text-xs text-[#84918D]">
              {isLoading ? "Loading attendance history…" : "No attendance records in this date range."}
            </p>
          )}
        </ChartCard>
      </div>

      {/* Recent Activity + Branch-wise Overview */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle>Last Attendance Activity</CardTitle>
            <CardDescription>Real-time check-ins across Fingerprint, Face Recognition, QR &amp; Desk</CardDescription>
          </CardHeader>
          <CardContent className="divide-y divide-[#EEF2EA] pt-0">
            {(dashboard?.lastAttendanceActivity?.length
              ? dashboard.lastAttendanceActivity.map((item) => ({
                  id: item.id,
                  memberId: item.memberId,
                  memberName: item.memberName,
                  memberCode: item.memberCode,
                  method:
                    item.method === "FINGERPRINT"
                      ? "Fingerprint"
                      : item.method === "FACE_RECOGNITION" || item.method === "BIOMETRIC_FACE_ID"
                        ? "Face Recognition"
                        : item.method === "QR_CODE" || item.method === "QR_SCAN"
                          ? "QR Scan"
                          : "Manual Desk",
                  checkInTime: item.checkInTime,
                  status: item.status === "CHECKED_IN" || item.status === "GRANTED" ? "Granted" : item.status,
                }))
              : attendance.slice(0, 6)
            ).map((a) => (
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
            {attendance.length === 0 && !dashboard?.lastAttendanceActivity?.length && (
              <p className="py-6 text-center text-xs text-[#84918D]">No recent check-ins.</p>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle>Branch-wise Attendance Overview</CardTitle>
            <CardDescription>Daily floor turnout across active clubs</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 pt-1">
            {branchAttendance.map((branch) => {
              const pct = maxBranchCheckIns > 0 ? Math.round((branch.checkIns / maxBranchCheckIns) * 100) : 0;
              return (
                <div key={branch.name} className="rounded-lg border border-[#E4EAE5] p-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#202C2B] flex items-center gap-1.5">
                      <Building2 className="h-3.5 w-3.5 text-[#075B55]" />
                      {branch.name}
                    </span>
                    <span className="font-mono font-semibold tabular-nums">
                      {branch.checkIns} check-ins
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#EEF2EA]">
                    <div className="h-full rounded-full bg-[#075B55]" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
            {branchAttendance.length === 0 && (
              <p className="py-6 text-center text-xs text-[#84918D]">
                {isLoading ? "Loading branch attendance…" : "No branch attendance records in this date range."}
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
