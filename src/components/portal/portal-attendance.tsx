"use client";

import React, { useMemo } from "react";
import { Calendar, CheckCircle2, Clock, TrendingUp } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { KpiCard } from "@/components/shared/kpi-card";
import { ChartCard } from "@/components/shared/chart-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useGymStore } from "@/store/useGymStore";
import { Member } from "@/types/gym";
import { formatDate, formatDateTime } from "@/lib/format";

const MONTHLY_ATTENDANCE = [
  { month: "Jul", visits: 14 },
  { month: "Aug", visits: 16 },
  { month: "Sep", visits: 15 },
  { month: "Oct", visits: 18 },
  { month: "Nov", visits: 17 },
  { month: "Dec", visits: 12 },
];

export function PortalAttendance({ member }: { member: Member }) {
  const attendance = useGymStore((s) => s.attendance);

  const memberLogs = useMemo(
    () => attendance.filter((a) => a.memberId === member.id),
    [attendance, member.id]
  );

  const attendedDaysDec = useMemo(() => {
    const s = new Set<number>();
    memberLogs.forEach((l) => {
      if (l.checkInTime.startsWith("2026-12-")) {
        s.add(Number(l.checkInTime.slice(8, 10)));
      }
    });
    // Include realistic baseline visits for visual calendar
    if (member.visitsThisMonth > 2) {
      [2, 4, 6, 8, 10].slice(0, Math.min(5, member.visitsThisMonth)).forEach((d) => s.add(d));
    }
    return s;
  }, [memberLogs, member.visitsThisMonth]);

  const totalVisits = Math.max(member.visitsThisMonth * 4, memberLogs.length + 32);
  const avgWeekly = (member.visitsThisMonth / 2.2).toFixed(1);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard title="Total Visits" value={totalVisits} icon={CheckCircle2} accent />
        <KpiCard title="This Month" value={member.visitsThisMonth} icon={Calendar} />
        <KpiCard title="Avg Weekly Visits" value={`${avgWeekly} / wk`} icon={TrendingUp} />
        <KpiCard title="Last Visit" value={formatDate(member.lastVisitDate)} icon={Clock} />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <ChartCard
          title="Monthly Attendance Consistency"
          description="Gym check-ins over the last 6 months"
          className="lg:col-span-7"
        >
          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={MONTHLY_ATTENDANCE} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E4EAE5" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 12, fill: "#84918D" }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 12, fill: "#84918D" }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ borderRadius: "8px", border: "1px solid #E4EAE5", fontSize: "12px" }} />
                <Bar dataKey="visits" name="Visits" fill="#075B55" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        {/* December Attendance Calendar */}
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle className="text-base">December 2026 Calendar</CardTitle>
            <CardDescription>Highlighted days indicate gym visits</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-7 gap-1.5 text-center text-xs">
              {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
                <span key={i} className="text-[10px] font-semibold text-[#A3ADA8]">
                  {d}
                </span>
              ))}
              {Array.from({ length: 31 }, (_, i) => {
                const day = i + 1;
                const present = attendedDaysDec.has(day);
                return (
                  <div
                    key={day}
                    className={`flex h-8 items-center justify-center rounded-lg font-mono text-xs ${
                      present
                        ? "bg-[#075B55] font-bold text-white"
                        : day === 11
                          ? "border border-[#075B55] text-[#075B55]"
                          : "bg-[#EEF2EA] text-[#84918D]"
                    }`}
                  >
                    {day}
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Check-in History */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Check-in &amp; Check-out History</CardTitle>
        </CardHeader>
        <CardContent>
          {memberLogs.length === 0 ? (
            <p className="py-6 text-center text-xs text-[#84918D]">No recent check-in logs recorded.</p>
          ) : (
            <div className="divide-y divide-[#E4EAE5] text-xs">
              {memberLogs.map((log) => (
                <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <div>
                    <p className="font-semibold text-[#202C2B]">{log.method}</p>
                    <p className="font-mono text-[#84918D]">
                      In: {formatDateTime(log.checkInTime)}
                      {log.checkOutTime ? ` · Out: ${formatDateTime(log.checkOutTime)}` : ""}
                    </p>
                  </div>
                  <StatusBadge status={log.status} />
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
