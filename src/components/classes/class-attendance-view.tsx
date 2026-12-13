"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Check, Clock, Users, XCircle } from "lucide-react";
import { KpiCard } from "@/components/shared/kpi-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/ui/select";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { formatDate } from "@/lib/format";
import { toast } from "sonner";

export function ClassAttendanceView() {
  const { filterByScope } = useTenantContext();
  const classes = useGymStore((s) => s.classes);
  const classBookings = useGymStore((s) => s.classBookings);
  const members = useGymStore((s) => s.members);
  const updateClassBookingStatus = useGymStore((s) => s.updateClassBookingStatus);
  const markClassAttendance = useGymStore((s) => s.markClassAttendance);

  const scopedClasses = useMemo(() => filterByScope(classes), [filterByScope, classes]);
  const [selectedClassId, setSelectedClassId] = useState(scopedClasses[0]?.id ?? "");

  const activeClass = useMemo(
    () => scopedClasses.find((c) => c.id === selectedClassId) ?? scopedClasses[0] ?? null,
    [scopedClasses, selectedClassId]
  );

  const sessionBookings = useMemo(
    () =>
      activeClass
        ? classBookings.filter(
            (b) => b.classId === activeClass.id && b.status !== "Cancelled" && b.status !== "Waitlisted"
          )
        : [],
    [activeClass, classBookings]
  );

  const registeredList = useMemo(() => {
    if (!activeClass) return [];
    const seen = new Set<string>();
    const items: {
      memberId: string;
      memberName: string;
      bookingId?: string;
      status: string;
      note?: string;
      attended: boolean;
    }[] = [];

    for (const b of sessionBookings) {
      seen.add(b.memberId);
      items.push({
        memberId: b.memberId,
        memberName: b.memberName,
        bookingId: b.id,
        status: b.status,
        note: b.attendanceNote,
        attended: b.status === "Attended" || activeClass.attendedMemberIds.includes(b.memberId),
      });
    }

    for (const memId of activeClass.bookedMemberIds) {
      if (seen.has(memId)) continue;
      const m = members.find((x) => x.id === memId);
      const isAtt = activeClass.attendedMemberIds.includes(memId);
      items.push({
        memberId: memId,
        memberName: m?.fullName ?? memId,
        status: isAtt ? "Attended" : "Confirmed",
        attended: isAtt,
      });
    }
    return items;
  }, [activeClass, sessionBookings, members]);

  const registeredCount = registeredList.length;
  const actualAttendance = registeredList.filter((r) => r.attended).length;
  const attendancePct = registeredCount ? Math.round((actualAttendance / registeredCount) * 100) : 0;
  const availableCap = activeClass ? Math.max(0, activeClass.capacity - activeClass.bookedMemberIds.length) : 0;

  const markStatus = (
    item: (typeof registeredList)[number],
    target: "Present" | "Late Arrival" | "Absent" | "No-show"
  ) => {
    if (!activeClass) return;
    if (item.bookingId) {
      if (target === "Present" || target === "Late Arrival") {
        updateClassBookingStatus(item.bookingId, "Attended", target === "Late Arrival" ? "Late Arrival" : "On Time");
      } else if (target === "No-show") {
        updateClassBookingStatus(item.bookingId, "No-show", "No-show");
      } else {
        updateClassBookingStatus(item.bookingId, "Confirmed", "Absent");
      }
    } else {
      const wantAttended = target === "Present" || target === "Late Arrival";
      if (wantAttended !== item.attended) {
        markClassAttendance(activeClass.id, item.memberId);
      }
    }
    toast.success(`${item.memberName} marked as ${target}`);
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs font-semibold text-[#202C2B]">Select Class Session:</span>
            <SelectField
              value={activeClass?.id ?? ""}
              onChange={(e) => setSelectedClassId(e.target.value)}
              options={scopedClasses.map((c) => ({
                label: `${c.title} — ${c.dayOfWeek} ${c.startTime} (${c.trainerName})`,
                value: c.id,
              }))}
              className="w-80"
            />
          </div>
          {activeClass ? <StatusBadge status={activeClass.status} /> : null}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard title="Registered Participants" value={registeredCount} icon={Users} />
        <KpiCard title="Actual Attendance" value={actualAttendance} icon={Check} accent />
        <KpiCard title="Attendance Rate" value={`${attendancePct}%`} icon={Clock} />
        <KpiCard title="Available Capacity" value={availableCap} subtitle={`Max ${activeClass?.capacity ?? 0}`} icon={Users} />
      </div>

      {activeClass ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              {activeClass.title} — Attendance Roster
            </CardTitle>
            <CardDescription>
              Coach {activeClass.trainerName} · {activeClass.studioRoom} ·{" "}
              {activeClass.sessionDate ? formatDate(activeClass.sessionDate) : activeClass.dayOfWeek}{" "}
              {activeClass.startTime}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {registeredList.length === 0 ? (
              <p className="py-8 text-center text-xs text-[#84918D]">No registered participants for this session yet.</p>
            ) : (
              <div className="divide-y divide-[#E4EAE5]">
                {registeredList.map((item) => (
                  <div key={item.memberId} className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs">
                    <div className="flex items-center gap-3">
                      <div>
                        <Link href={`/members/${item.memberId}`} className="font-semibold text-[#202C2B] hover:text-[#075B55]">
                          {item.memberName}
                        </Link>
                        {item.note ? <p className="text-[11px] text-[#84918D]">{item.note}</p> : null}
                      </div>
                      <StatusBadge status={item.status} />
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        size="sm"
                        variant={item.attended && item.note !== "Late Arrival" ? "default" : "outline"}
                        className="h-7 px-2.5 text-xs"
                        onClick={() => markStatus(item, "Present")}
                      >
                        <Check className="h-3 w-3" />
                        Present
                      </Button>
                      <Button
                        size="sm"
                        variant={item.note === "Late Arrival" ? "default" : "outline"}
                        className="h-7 px-2.5 text-xs"
                        onClick={() => markStatus(item, "Late Arrival")}
                      >
                        <Clock className="h-3 w-3" />
                        Late
                      </Button>
                      <Button
                        size="sm"
                        variant={item.note === "Absent" ? "destructive" : "outline"}
                        className="h-7 px-2.5 text-xs"
                        onClick={() => markStatus(item, "Absent")}
                      >
                        Absent
                      </Button>
                      <Button
                        size="sm"
                        variant={item.status === "No-show" ? "destructive" : "outline"}
                        className="h-7 px-2.5 text-xs"
                        onClick={() => markStatus(item, "No-show")}
                      >
                        <XCircle className="h-3 w-3" />
                        No-show
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
