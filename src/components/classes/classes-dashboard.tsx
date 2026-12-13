"use client";

import React, { useMemo } from "react";
import {
  Activity,
  CalendarDays,
  CheckCircle2,
  Clock,
  Dumbbell,
  TrendingUp,
  Users,
} from "lucide-react";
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
import { StatusBadge } from "@/components/shared/status-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { formatDate } from "@/lib/format";

const CLASS_ATTENDANCE_TREND = [
  { day: "Mon", attendancePct: 84, bookings: 48 },
  { day: "Tue", attendancePct: 79, bookings: 42 },
  { day: "Wed", attendancePct: 88, bookings: 54 },
  { day: "Thu", attendancePct: 82, bookings: 46 },
  { day: "Fri", attendancePct: 91, bookings: 62 },
  { day: "Sat", attendancePct: 94, bookings: 68 },
  { day: "Sun", attendancePct: 76, bookings: 32 },
];

export function ClassesDashboard() {
  const { filterByScope, getBranchName } = useTenantContext();
  const classes = useGymStore((s) => s.classes);
  const classBookings = useGymStore((s) => s.classBookings);
  const trainers = useGymStore((s) => s.trainers);

  const scopedClasses = useMemo(() => filterByScope(classes), [filterByScope, classes]);
  const scopedBookings = useMemo(() => filterByScope(classBookings), [filterByScope, classBookings]);
  const scopedTrainers = useMemo(() => filterByScope(trainers), [filterByScope, trainers]);

  const stats = useMemo(() => {
    const classesToday = scopedClasses.filter(
      (c) => c.dayOfWeek === "Fri" || c.sessionDate === "2026-12-11"
    ).length;
    const upcomingSessions = scopedClasses.filter((c) => c.status === "Scheduled").length;
    const totalBookings = scopedBookings.filter((b) => b.status !== "Cancelled").length;
    const totalCap = scopedClasses.reduce((s, c) => s + c.capacity, 0);
    const totalBookedSlots = scopedClasses.reduce((s, c) => s + c.bookedMemberIds.length, 0);
    const availableSlots = Math.max(0, totalCap - totalBookedSlots);

    const completedClasses = scopedClasses.filter((c) => c.status === "Completed");
    const avgAttendanceRate = completedClasses.length
      ? Math.round(
          (completedClasses.reduce(
            (s, c) => s + (c.bookedMemberIds.length ? c.attendedMemberIds.length / c.bookedMemberIds.length : 0),
            0
          ) /
            completedClasses.length) *
            100
        )
      : 86;

    return {
      totalClasses: scopedClasses.length,
      classesToday,
      upcomingSessions,
      totalBookings,
      availableSlots,
      avgAttendanceRate,
    };
  }, [scopedClasses, scopedBookings]);

  const popularClassesData = useMemo(
    () =>
      [...scopedClasses]
        .sort((a, b) => b.bookedMemberIds.length - a.bookedMemberIds.length)
        .slice(0, 6)
        .map((c) => ({
          name: c.title.length > 16 ? `${c.title.slice(0, 14)}…` : c.title,
          Booked: c.bookedMemberIds.length,
          Capacity: c.capacity,
        })),
    [scopedClasses]
  );

  const trainerWorkload = useMemo(
    () =>
      scopedTrainers.map((t) => {
        const clsList = scopedClasses.filter((c) => c.trainerId === t.id);
        return {
          trainer: t,
          classCount: clsList.length,
          participants: clsList.reduce((s, c) => s + c.bookedMemberIds.length, 0),
        };
      }),
    [scopedTrainers, scopedClasses]
  );

  const weeklySummary = useMemo(() => {
    const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
    return days.map((d) => ({
      day: d,
      sessions: scopedClasses.filter((c) => c.dayOfWeek === d),
    }));
  }, [scopedClasses]);

  return (
    <div className="space-y-6">
      {/* 6 KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <KpiCard title="Total Classes" value={stats.totalClasses} subtitle="Active studio catalog" icon={CalendarDays} accent />
        <KpiCard title="Classes Today" value={stats.classesToday} subtitle="Friday timetable" icon={Clock} />
        <KpiCard title="Upcoming Sessions" value={stats.upcomingSessions} subtitle="Open for booking" icon={Dumbbell} />
        <KpiCard title="Total Bookings" value={stats.totalBookings} subtitle="Confirmed + Attended" icon={Users} />
        <KpiCard title="Available Slots" value={stats.availableSlots} subtitle="Remaining seats" icon={Activity} />
        <KpiCard title="Avg Attendance Rate" value={`${stats.avgAttendanceRate}%`} delta="Demo metric" icon={CheckCircle2} />
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ChartCard title="Popular Classes vs Capacity" description="Current booked participants against studio capacity">
          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={popularClassesData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E4EAE5" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ borderRadius: "8px", border: "1px solid #E4EAE5", fontSize: "12px" }} />
                <Bar dataKey="Booked" fill="#075B55" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Capacity" fill="#E4EAE5" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        <ChartCard
          title="Weekly Class Attendance Trends (Demo)"
          description="Daily turnout percentage and total bookings across the week"
        >
          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={CLASS_ATTENDANCE_TREND} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E4EAE5" vertical={false} />
                <XAxis dataKey="day" tick={{ fontSize: 12, fill: "#84918D" }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 12, fill: "#84918D" }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ borderRadius: "8px", border: "1px solid #E4EAE5", fontSize: "12px" }} />
                <Line type="monotone" dataKey="attendancePct" name="Attendance %" stroke="#27845C" strokeWidth={2.5} />
                <Line type="monotone" dataKey="bookings" name="Bookings" stroke="#075B55" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
      </div>

      {/* Weekly Overview + Trainer Workload + Recent Activity */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">Weekly Schedule Overview</CardTitle>
            <CardDescription>Sessions distributed Monday – Sunday</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {weeklySummary.map((item) => (
              <div key={item.day} className="flex items-center justify-between rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] px-3 py-2">
                <span className="font-semibold text-[#202C2B]">{item.day}</span>
                <span className="text-[#84918D]">
                  {item.sessions.length > 0
                    ? item.sessions.map((s) => s.title).slice(0, 2).join(", ")
                    : "Rest / Open Floor"}
                </span>
                <Badge variant={item.sessions.length > 0 ? "default" : "neutral"}>{item.sessions.length}</Badge>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-semibold">
              <TrendingUp className="h-4 w-4 text-[#075B55]" />
              Trainer Class Workload
            </CardTitle>
            <CardDescription>Group classes assigned per coach</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            {trainerWorkload.map(({ trainer, classCount, participants }) => (
              <div key={trainer.id} className="flex items-center justify-between rounded-lg border border-[#E4EAE5] p-2.5">
                <div>
                  <p className="font-semibold text-[#202C2B]">{trainer.name}</p>
                  <p className="text-[11px] text-[#84918D]">{getBranchName(trainer.branchId)}</p>
                </div>
                <div className="text-right">
                  <p className="font-semibold text-[#075B55]">{classCount} classes</p>
                  <p className="text-[11px] text-[#84918D]">{participants} booked</p>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">Recent Class Booking Activity</CardTitle>
            <CardDescription>Latest member reservations &amp; check-ins</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            {scopedBookings.slice(0, 5).map((bk) => (
              <div key={bk.id} className="flex items-center justify-between gap-2 rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-2.5">
                <div className="min-w-0">
                  <p className="font-semibold text-[#202C2B] truncate">{bk.memberName}</p>
                  <p className="text-[11px] text-[#84918D] truncate">
                    {bk.className} · {formatDate(bk.sessionDate)}
                  </p>
                </div>
                <StatusBadge status={bk.status} />
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
