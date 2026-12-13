"use client";

import React, { useMemo } from "react";
import Link from "next/link";
import {
  Cake,
  Dumbbell,
  IndianRupee,
  UserCheck,
  UserCog,
  Users,
  UserX,
} from "lucide-react";
import {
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { formatDate, formatINR, getInitials } from "@/lib/format";

const ROLE_COLORS = ["#075B55", "#202C2B", "#0EA5E9", "#27845C", "#0B7168", "#D4A72C"];

export function StaffDashboard() {
  const { filterByScope, getBranchName } = useTenantContext();
  const staff = useGymStore((s) => s.staff);
  const trainers = useGymStore((s) => s.trainers);
  const payroll = useGymStore((s) => s.payroll);
  const staffAttendance = useGymStore((s) => s.staffAttendance);
  const trainerSessions = useGymStore((s) => s.trainerSessions);

  const scopedStaff = useMemo(() => filterByScope(staff), [filterByScope, staff]);
  const scopedTrainers = useMemo(() => filterByScope(trainers), [filterByScope, trainers]);
  const scopedPayroll = useMemo(() => filterByScope(payroll), [filterByScope, payroll]);
  const scopedAttendance = useMemo(() => filterByScope(staffAttendance), [filterByScope, staffAttendance]);
  const scopedSessions = useMemo(() => filterByScope(trainerSessions), [filterByScope, trainerSessions]);

  const metrics = useMemo(() => {
    const activeTrainers = scopedTrainers.filter((t) => t.status === "Active").length;
    const supportStaff = scopedStaff.filter((s) => s.employmentStatus !== "Inactive").length;
    const totalTeam = scopedTrainers.length + scopedStaff.length;
    const presentToday =
      scopedStaff.filter((s) => s.attendanceToday === "Checked In").length + activeTrainers;
    const absentToday = scopedStaff.filter((s) => s.attendanceToday === "Absent").length;
    const monthlySalaryExpense =
      scopedStaff.reduce((sum, s) => sum + s.baseSalary + (s.allowances ?? 0), 0) +
      scopedTrainers.reduce((sum, t) => sum + t.baseSalary, 0);

    return {
      totalTeam,
      activeTrainers,
      supportStaff,
      presentToday,
      absentToday,
      monthlySalaryExpense,
    };
  }, [scopedStaff, scopedTrainers]);

  const roleDistribution = useMemo(() => {
    const counts: Record<string, number> = {
      Trainers: scopedTrainers.length,
    };
    scopedStaff.forEach((s) => {
      counts[s.role] = (counts[s.role] ?? 0) + 1;
    });
    return Object.entries(counts).map(([name, value]) => ({ name, value }));
  }, [scopedStaff, scopedTrainers]);

  const upcomingBirthdays = useMemo(() => {
    const combined = [
      ...scopedStaff.map((s) => ({
        id: s.id,
        name: s.name,
        role: s.role,
        dob: s.dateOfBirth,
        branchId: s.branchId,
      })),
      ...scopedTrainers.map((t) => ({
        id: t.id,
        name: t.name,
        role: "Personal Trainer",
        dob: t.dateOfBirth,
        branchId: t.branchId,
      })),
    ];
    return combined
      .filter((p) => p.dob && p.dob.slice(5, 7) === "12")
      .sort((a, b) => (a.dob ?? "").slice(8).localeCompare((b.dob ?? "").slice(8)));
  }, [scopedStaff, scopedTrainers]);

  const recentActivities = useMemo(() => {
    const attItems = scopedAttendance.slice(0, 4).map((a) => ({
      id: a.id,
      title: `${a.staffName} (${a.role})`,
      detail: `${a.status} · ${a.checkInTime ?? "No punch"} · ${a.date}`,
      status: a.status,
    }));
    const sessItems = scopedSessions.slice(0, 2).map((s) => ({
      id: s.id,
      title: `PT Session: ${s.trainerName} → ${s.memberName}`,
      detail: `${s.sessionType} · ${s.date} ${s.startTime}`,
      status: s.status,
    }));
    return [...attItems, ...sessItems].slice(0, 5);
  }, [scopedAttendance, scopedSessions]);

  const payrollPaid = scopedPayroll.filter((p) => p.status === "Processed").reduce((s, p) => s + p.netPay, 0);
  const payrollPending = scopedPayroll.filter((p) => p.status === "Pending").reduce((s, p) => s + p.netPay, 0);

  return (
    <div className="space-y-6">
      {/* 6 KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <KpiCard title="Total Staff" value={metrics.totalTeam} subtitle="Trainers + Support" icon={Users} accent />
        <KpiCard title="Active Trainers" value={metrics.activeTrainers} subtitle="Certified coaches" icon={Dumbbell} />
        <KpiCard title="Support Staff" value={metrics.supportStaff} subtitle="Ops, Sales & Desk" icon={UserCog} />
        <KpiCard title="Staff Present Today" value={metrics.presentToday} delta="On floor" deltaType="up" icon={UserCheck} />
        <KpiCard title="Staff Absent Today" value={metrics.absentToday} subtitle="Requires shift cover" icon={UserX} />
        <KpiCard
          title="Monthly Salary Expense"
          value={formatINR(metrics.monthlySalaryExpense, true)}
          subtitle="Base + allowances (Demo)"
          icon={IndianRupee}
        />
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <ChartCard
          className="lg:col-span-2"
          title="Trainer Performance (Monthly Sessions)"
          description="Completed 1-on-1 personal training sessions across coaches"
        >
          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={scopedTrainers} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E4EAE5" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ borderRadius: "8px", border: "1px solid #E4EAE5", fontSize: "12px" }} />
                <Bar dataKey="monthlySessionsCompleted" name="Sessions" fill="#075B55" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        <ChartCard title="Staff Distribution by Role" description="Headcount split across functions">
          <div className="h-[180px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={roleDistribution}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={45}
                  outerRadius={70}
                  paddingAngle={3}
                >
                  {roleDistribution.map((entry, idx) => (
                    <Cell key={entry.name} fill={ROLE_COLORS[idx % ROLE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip contentStyle={{ borderRadius: "8px", border: "1px solid #E4EAE5", fontSize: "12px" }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 space-y-1 border-t border-[#EEF2EA] pt-2.5 text-xs">
            {roleDistribution.map((r, idx) => (
              <div key={r.name} className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-[#202C2B]">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: ROLE_COLORS[idx % ROLE_COLORS.length] }}
                  />
                  {r.name}
                </span>
                <span className="font-semibold tabular-nums">{r.value}</span>
              </div>
            ))}
          </div>
        </ChartCard>
      </div>

      {/* Bottom Row: Attendance + Payroll Overview + Birthdays + Recent Activities */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Monthly Payroll Overview */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <div>
              <CardTitle className="text-sm font-semibold">Monthly Payroll Overview</CardTitle>
              <CardDescription>December 2026 payout progress (Demo)</CardDescription>
            </div>
            <Link href="/payroll">
              <Button variant="ghost" size="sm" className="h-7 text-xs text-[#075B55]">
                Open Payroll
              </Button>
            </Link>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-3">
                <p className="text-[11px] text-[#84918D]">Paid Salaries</p>
                <p className="mt-1 text-base font-bold text-[#27845C] tabular-nums">{formatINR(payrollPaid)}</p>
              </div>
              <div className="rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-3">
                <p className="text-[11px] text-[#84918D]">Pending Payouts</p>
                <p className="mt-1 text-base font-bold text-[#075B55] tabular-nums">{formatINR(payrollPending)}</p>
              </div>
            </div>
            <div className="space-y-1.5 pt-1">
              <p className="font-medium text-[#202C2B]">Today&apos;s Floor Attendance</p>
              {scopedStaff.slice(0, 4).map((st) => (
                <div key={st.id} className="flex items-center justify-between rounded-md bg-[#EEF2EA] px-2.5 py-1.5">
                  <span className="font-medium text-[#202C2B]">{st.name}</span>
                  <StatusBadge status={st.attendanceToday} />
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Upcoming Staff Birthdays */}
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center gap-2">
              <Cake className="h-4 w-4 text-[#075B55]" />
              <CardTitle className="text-sm font-semibold">Upcoming Team Birthdays</CardTitle>
            </div>
            <CardDescription>December celebrations across branches</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            {upcomingBirthdays.length === 0 ? (
              <p className="py-6 text-center text-[#84918D]">No staff birthdays this month.</p>
            ) : (
              upcomingBirthdays.map((b) => (
                <Link
                  key={b.id}
                  href={`/staff/${b.id}`}
                  className="flex items-center justify-between rounded-lg border border-[#E4EAE5] p-2.5 hover:bg-[#EEF2EA]"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#E8F3EF] text-[11px] font-bold text-[#075B55]">
                      {getInitials(b.name)}
                    </div>
                    <div>
                      <p className="font-semibold text-[#202C2B]">{b.name}</p>
                      <p className="text-[11px] text-[#84918D]">
                        {b.role} · {getBranchName(b.branchId)}
                      </p>
                    </div>
                  </div>
                  <Badge variant="default">{formatDate(b.dob ?? "")}</Badge>
                </Link>
              ))
            )}
          </CardContent>
        </Card>

        {/* Recent Staff Activities */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">Recent Staff & Trainer Activity</CardTitle>
            <CardDescription>Latest shift check-ins and PT session logs</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            {recentActivities.map((act) => (
              <div
                key={act.id}
                className="flex items-start justify-between gap-2 rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-2.5"
              >
                <div className="min-w-0">
                  <p className="font-medium text-[#202C2B] truncate">{act.title}</p>
                  <p className="mt-0.5 text-[11px] text-[#84918D]">{act.detail}</p>
                </div>
                <StatusBadge status={act.status} />
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
