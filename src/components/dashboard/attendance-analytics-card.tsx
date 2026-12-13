"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Clock, Moon, Sun, Users } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartCard } from "@/components/shared/chart-card";
import { ATTENDANCE_WEEKLY_DATA, PEAK_HOURS_DATA } from "@/data/engagement-fitness-ai";
import { cn } from "@/lib/utils";

export function AttendanceAnalyticsCard({
  todayCount,
  branchScale = 1,
}: {
  todayCount: number;
  branchScale?: number;
}) {
  const [tab, setTab] = useState<"shifts" | "weekly" | "hours">("shifts");

  const weeklyScaled = ATTENDANCE_WEEKLY_DATA.map((d) => ({
    ...d,
    checkIns: Math.round(d.checkIns * branchScale),
    morning: Math.round(d.morning * branchScale),
    evening: Math.round(d.evening * branchScale),
  }));

  const hoursScaled = PEAK_HOURS_DATA.map((h) => ({
    ...h,
    traffic: Math.round(h.traffic * branchScale),
  }));

  const totalMorning = weeklyScaled.reduce((s, d) => s + d.morning, 0);
  const totalEvening = weeklyScaled.reduce((s, d) => s + d.evening, 0);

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
            <p className="font-bold text-[#202C2B]">6–8 PM</p>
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
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EEF2EA" />
              <XAxis dataKey="day" tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} width={34} />
              <Tooltip contentStyle={{ borderRadius: "12px", border: "1px solid #D6E1DA", fontSize: "12px" }} />
              <Bar dataKey="morning" name="Morning (AM)" fill="#075B55" radius={[5, 5, 0, 0]} />
              <Bar dataKey="evening" name="Evening (PM)" fill="#A8D5C8" radius={[5, 5, 0, 0]} />
            </BarChart>
          ) : tab === "weekly" ? (
            <BarChart data={weeklyScaled} margin={{ top: 6, right: 6, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EEF2EA" />
              <XAxis dataKey="day" tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} width={34} />
              <Tooltip contentStyle={{ borderRadius: "12px", border: "1px solid #D6E1DA", fontSize: "12px" }} />
              <Bar dataKey="checkIns" name="Total Check-ins" fill="#075B55" radius={[6, 6, 0, 0]} />
            </BarChart>
          ) : (
            <BarChart data={hoursScaled} margin={{ top: 6, right: 6, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EEF2EA" />
              <XAxis dataKey="hour" tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} width={34} />
              <Tooltip contentStyle={{ borderRadius: "12px", border: "1px solid #D6E1DA", fontSize: "12px" }} />
              <Bar dataKey="traffic" name="Avg Hourly Members" fill="#0B7168" radius={[6, 6, 0, 0]} />
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
    </ChartCard>
  );
}
