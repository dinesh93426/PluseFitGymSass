"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { CalendarDays } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/shared/status-badge";
import { AttendanceLog } from "@/types/gym";
import { cn } from "@/lib/utils";

// December 2026 starts on Tuesday (index 1 if Mon-start, 2 if Sun-start). Using Sun..Sat header: Dec 1 2026 is Tuesday (offset 2)
const DEC_2026_DAYS = Array.from({ length: 31 }, (_, i) => i + 1);
const HOLIDAYS = new Set([25]);

export function AttendanceCalendarView({ attendance }: { attendance: AttendanceLog[] }) {
  const [selectedDay, setSelectedDay] = useState<number>(11);

  const logsByDay = useMemo(() => {
    const map = new Map<number, AttendanceLog[]>();
    attendance.forEach((a) => {
      if (!a.checkInTime.startsWith("2026-12-")) return;
      const dayNum = Number(a.checkInTime.slice(8, 10));
      const arr = map.get(dayNum) ?? [];
      arr.push(a);
      map.set(dayNum, arr);
    });
    return map;
  }, [attendance]);

  const selectedIso = `2026-12-${String(selectedDay).padStart(2, "0")}`;
  const selectedLogs = logsByDay.get(selectedDay) ?? [];

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <Card className="lg:col-span-7">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2">
                <CalendarDays className="h-4 w-4 text-[#075B55]" />
                December 2026 Attendance Calendar
              </CardTitle>
              <CardDescription>Click any date to inspect member check-ins</CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#84918D]">
              <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-[#27845C]" /> Attended</span>
              <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-[#E4EAE5]" /> Weekend</span>
              <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-[#6D9FC4]" /> Holiday</span>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-semibold text-[#84918D] mb-2">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
              <div key={d} className="py-1">{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1.5">
            {/* Dec 1 2026 is Tuesday -> 2 blank cells (Sun, Mon) */}
            <div />
            <div />
            {DEC_2026_DAYS.map((day) => {
              const weekdayIdx = (day + 1) % 7; // Sun=0, Sat=6
              const isWeekend = weekdayIdx === 0 || weekdayIdx === 6;
              const isHoliday = HOLIDAYS.has(day);
              const count = (logsByDay.get(day) ?? []).length;
              const isSelected = selectedDay === day;
              const isPastOrToday = day <= 11;

              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => setSelectedDay(day)}
                  className={cn(
                    "flex h-14 flex-col items-center justify-between rounded-lg border p-1.5 text-xs transition-all cursor-pointer",
                    isSelected
                      ? "border-[#075B55] bg-[#E8F3EF] ring-1 ring-[#075B55]"
                      : isHoliday
                        ? "border-[#CFE0EC] bg-[#EBF3F8]"
                        : isWeekend
                          ? "border-[#E4EAE5] bg-[#EEF2EA]"
                          : "border-[#E4EAE5] bg-white hover:border-[#D6E1DA]"
                  )}
                >
                  <span className={cn("font-semibold tabular-nums", day === 11 && "text-[#075B55]")}>
                    {day}
                  </span>
                  {isHoliday ? (
                    <span className="text-[9px] font-semibold text-[#4D7FA4]">Holiday</span>
                  ) : count > 0 ? (
                    <span className="rounded-full bg-[#E8F3EF] px-1.5 py-0.2 text-[10px] font-bold text-[#27845C] tabular-nums">
                      {count}
                    </span>
                  ) : isPastOrToday ? (
                    <span className="text-[9px] text-[#A3ADA8]">0 logs</span>
                  ) : (
                    <span className="text-[9px] text-[#D6E1DA]">—</span>
                  )}
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <Card className="lg:col-span-5">
        <CardHeader>
          <CardTitle>Check-ins on {selectedIso}</CardTitle>
          <CardDescription>
            {HOLIDAYS.has(selectedDay)
              ? "Christmas Public Holiday — Reduced Club Hours"
              : `${selectedLogs.length} recorded log(s) for this date`}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2.5">
          {selectedLogs.length === 0 ? (
            <p className="py-10 text-center text-xs text-[#84918D]">
              No member check-ins logged on {selectedIso} in the current branch filter.
            </p>
          ) : (
            selectedLogs.map((l) => (
              <Link
                key={l.id}
                href={`/attendance/${l.memberId}`}
                className="flex items-center justify-between rounded-lg border border-[#E4EAE5] p-3 hover:border-[#075B55] transition-colors text-xs"
              >
                <div>
                  <p className="font-semibold text-[#202C2B]">{l.memberName} ({l.memberCode})</p>
                  <p className="text-[#84918D]">
                    {new Date(l.checkInTime).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })} · {l.method}
                  </p>
                </div>
                <StatusBadge status={l.status} />
              </Link>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
