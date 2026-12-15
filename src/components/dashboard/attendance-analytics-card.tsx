"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Clock, Moon, Sun, Users } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartCard } from "@/components/shared/chart-card";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { cn } from "@/lib/utils";

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function AttendanceAnalyticsCard({
  todayCount,
}: {
  todayCount: number;
  branchScale?: number;
}) {
  const [tab, setTab] = useState<"shifts" | "weekly" | "hours">("shifts");
  const attendance = useGymStore((s) => s.attendance);
  const { filterByScope } = useTenantContext();

  const { weeklyScaled, hoursScaled, totalMorning, totalEvening, peakHourLabel } = useMemo(() => {
    const logs = filterByScope(attendance).filter((a) => a.status === "Granted");
    const dayMap = new Map<string, { day: string; checkIns: number; morning: number; evening: number }>();
    for (const d of ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]) {
      dayMap.set(d, { day: d, checkIns: 0, morning: 0, evening: 0 });
    }
    const hourMap = new Map<number, number>();
    let am = 0;
    let pm = 0;

    for (const log of logs) {
      const dt = log.checkInTime ? new Date(log.checkInTime) : new Date();
      const dayLabel = DAY_NAMES[dt.getDay()] ?? "Mon";
      const hr = dt.getHours();
      const row = dayMap.get(dayLabel);
      if (row) {
        row.checkIns += 1;
        if (hr < 12) {
          row.morning += 1;
          am += 1;
        } else {
          row.evening += 1;
          pm += 1;
        }
      }
      hourMap.set(hr, (hourMap.get(hr) ?? 0) + 1);
    }

    const hoursList = Array.from(hourMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([h, count]) => ({
        hour: `${String(h).padStart(2, "0")}:00`,
        traffic: count,
      }));

    const topHour = hoursList.slice().sort((a, b) => b.traffic - a.traffic)[0]?.hour ?? "—";

    return {
      weeklyScaled: Array.from(dayMap.values()),
      hoursScaled: hoursList.length > 0 ? hoursList : [{ hour: "06:00", traffic: 0 }, { hour: "18:00", traffic: 0 }],
      totalMorning: am,
      totalEvening: pm,
      peakHourLabel: topHour,
    };
  }, [attendance, filterByScope]);

  return (
    <ChartCard
      title="Attendance Analytics"
      description="Daily footfall, peak floor hours & morning vs evening shift split"
      className="lg:col-span-6"
      rightSlot={
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl border border-[#E4EAE5] bg-[#EEF2EA] p-0.5 text-[11px] font-medium">
            <button
              type="button"
              onClick={() => setTab("shifts")}
              className={cn(
                "rounded-lg px-2.5 py-1 transition-colors cursor-pointer",
                tab === "shifts" ? "bg-white text-[#075B55] font-semibold shadow-xs" : "text-[#84918D] hover:text-[#202C2B]"
              )}
            >
              AM vs PM
            </button>
            <button
              type="button"
              onClick={() => setTab("weekly")}
              className={cn(
                "rounded-lg px-2.5 py-1 transition-colors cursor-pointer",
                tab === "weekly" ? "bg-white text-[#075B55] font-semibold shadow-xs" : "text-[#84918D] hover:text-[#202C2B]"
              )}
            >
              Weekly
            </button>
            <button
              type="button"
              onClick={() => setTab("hours")}
              className={cn(
                "rounded-lg px-2.5 py-1 transition-colors cursor-pointer",
                tab === "hours" ? "bg-white text-[#075B55] font-semibold shadow-xs" : "text-[#84918D] hover:text-[#202C2B]"
              )}
            >
              Peak Hours
            </button>
          </div>
          <Link href="/attendance" className="hidden sm:inline-flex items-center text-xs font-medium text-[#075B55] hover:underline">
            Live <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      }
    >
      <div className="mb-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4 text-xs">
        <div className="flex items-center gap-2 rounded-xl border border-[#DCECE5] bg-[#E8F3EF]/70 px-2.5 py-2">
          <Users className="h-3.5 w-3.5 text-[#075B55]" />
          <div>
            <p className="text-[10px] text-[#84918D]">Today</p>
            <p className="font-bold text-[#202C2B] tabular-nums">{todayCount}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 rounded-xl border border-[#E4EAE5] bg-white px-2.5 py-2">
          <Clock className="h-3.5 w-3.5 text-[#075B55]" />
          <div>
            <p className="text-[10px] text-[#84918D]">Peak Hour</p>
            <p className="font-bold text-[#202C2B]">{peakHourLabel}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 rounded-xl border border-[#E4EAE5] bg-white px-2.5 py-2">
          <Sun className="h-3.5 w-3.5 text-[#27845C]" />
          <div>
            <p className="text-[10px] text-[#84918D]">Morning</p>
            <p className="font-bold text-[#202C2B] tabular-nums">{totalMorning}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 rounded-xl border border-[#E4EAE5] bg-white px-2.5 py-2">
          <Moon className="h-3.5 w-3.5 text-[#6D9FC4]" />
          <div>
            <p className="text-[10px] text-[#84918D]">Evening</p>
            <p className="font-bold text-[#202C2B] tabular-nums">{totalEvening}</p>
          </div>
        </div>
      </div>

      <div className="h-56 w-full">
        <ResponsiveContainer width="100%" height="100%">
          {tab === "shifts" ? (
            <BarChart data={weeklyScaled} margin={{ top: 6, right: 6, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="4 4" vertical={false} stroke="#E5EAEA" />
              <XAxis dataKey="day" tick={{ fontSize: 11, fill: "#64748B" }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 11, fill: "#64748B" }} axisLine={false} tickLine={false} width={34} />
              <Tooltip contentStyle={{ borderRadius: "12px", border: "1px solid #E5EAEA", fontSize: "12px" }} />
              <Bar dataKey="morning" name="Morning (AM)" fill="#10B981" radius={[5, 5, 0, 0]} />
              <Bar dataKey="evening" name="Evening (PM)" fill="#22D3EE" radius={[5, 5, 0, 0]} />
            </BarChart>
          ) : tab === "weekly" ? (
            <BarChart data={weeklyScaled} margin={{ top: 6, right: 6, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="4 4" vertical={false} stroke="#E5EAEA" />
              <XAxis dataKey="day" tick={{ fontSize: 11, fill: "#64748B" }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 11, fill: "#64748B" }} axisLine={false} tickLine={false} width={34} />
              <Tooltip contentStyle={{ borderRadius: "12px", border: "1px solid #E5EAEA", fontSize: "12px" }} />
              <Bar dataKey="checkIns" name="Total Check-ins" fill="#10B981" radius={[6, 6, 0, 0]} />
            </BarChart>
          ) : (
            <BarChart data={hoursScaled} margin={{ top: 6, right: 6, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="4 4" vertical={false} stroke="#E5EAEA" />
              <XAxis dataKey="hour" tick={{ fontSize: 11, fill: "#64748B" }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 11, fill: "#64748B" }} axisLine={false} tickLine={false} width={34} />
              <Tooltip contentStyle={{ borderRadius: "12px", border: "1px solid #E5EAEA", fontSize: "12px" }} />
              <Bar dataKey="traffic" name="Avg Hourly Members" fill="#22D3EE" radius={[6, 6, 0, 0]} />
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
    </ChartCard>
  );
}
