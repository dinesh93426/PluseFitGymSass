"use client";

import React, { useMemo, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Edit3, Plus, XCircle } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { SelectField } from "@/components/ui/select";
import { StatusBadge } from "@/components/shared/status-badge";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { GymClass } from "@/types/gym";
import { ClassFormDialog } from "./class-form-dialog";
import { toast } from "sonner";

const DAYS: { day: GymClass["dayOfWeek"]; date: string; label: string }[] = [
  { day: "Mon", date: "2026-12-07", label: "Mon, 07 Dec" },
  { day: "Tue", date: "2026-12-08", label: "Tue, 08 Dec" },
  { day: "Wed", date: "2026-12-09", label: "Wed, 09 Dec" },
  { day: "Thu", date: "2026-12-10", label: "Thu, 10 Dec" },
  { day: "Fri", date: "2026-12-11", label: "Fri, 11 Dec (Today)" },
  { day: "Sat", date: "2026-12-12", label: "Sat, 12 Dec" },
  { day: "Sun", date: "2026-12-13", label: "Sun, 13 Dec" },
];

export function ClassCalendarView() {
  const { activeGymId, gymBranches, activeBranchId } = useTenantContext();
  const classes = useGymStore((s) => s.classes);
  const trainers = useGymStore((s) => s.trainers);
  const updateClassStatus = useGymStore((s) => s.updateClassStatus);

  const [viewType, setViewType] = useState<"day" | "week" | "month">("week");
  const [selectedDayIdx, setSelectedDayIdx] = useState(4); // Fri
  const [trainerFilter, setTrainerFilter] = useState("All");
  const [branchFilter, setBranchFilter] = useState(activeBranchId);

  const [formOpen, setFormOpen] = useState(false);
  const [editingClass, setEditingClass] = useState<GymClass | null>(null);
  const [createDay, setCreateDay] = useState<GymClass["dayOfWeek"]>("Fri");
  const [createDate, setCreateDate] = useState("2026-12-11");

  const gymTrainers = useMemo(
    () => trainers.filter((t) => t.gymId === activeGymId || activeGymId === "gym-2"),
    [trainers, activeGymId]
  );

  const visibleClasses = useMemo(
    () =>
      classes.filter(
        (c) =>
          (c.gymId === activeGymId || activeGymId === "gym-2") &&
          (branchFilter === "all" || c.branchId === branchFilter) &&
          (trainerFilter === "All" || c.trainerId === trainerFilter)
      ),
    [classes, activeGymId, branchFilter, trainerFilter]
  );

  const activeDay = DAYS[selectedDayIdx];

  return (
    <div className="space-y-5">
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1 rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-0.5 text-xs">
              {(["day", "week", "month"] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setViewType(v)}
                  className={`rounded-md px-2.5 py-1 capitalize font-medium cursor-pointer ${
                    viewType === v ? "bg-white text-[#202C2B] shadow-xs" : "text-[#84918D]"
                  }`}
                >
                  {v}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1">
              <Button
                size="icon"
                variant="outline"
                className="h-8 w-8"
                onClick={() => setSelectedDayIdx((i) => (i > 0 ? i - 1 : 6))}
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <span className="px-2 text-xs font-semibold text-[#202C2B]">
                {viewType === "day" ? activeDay.label : viewType === "week" ? "07 – 13 Dec 2026" : "December 2026"}
              </span>
              <Button
                size="icon"
                variant="outline"
                className="h-8 w-8"
                onClick={() => setSelectedDayIdx((i) => (i < 6 ? i + 1 : 0))}
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="w-44">
              <SelectField
                value={trainerFilter}
                onChange={(e) => setTrainerFilter(e.target.value)}
                options={[
                  { label: "All Trainers", value: "All" },
                  ...gymTrainers.map((t) => ({ label: t.name, value: t.id })),
                ]}
              />
            </div>
            <div className="w-44">
              <SelectField
                value={branchFilter}
                onChange={(e) => setBranchFilter(e.target.value)}
                options={[
                  { label: "All Branches", value: "all" },
                  ...gymBranches.map((b) => ({ label: b.name, value: b.id })),
                ]}
              />
            </div>
            <Button
              onClick={() => {
                setEditingClass(null);
                setCreateDay(activeDay.day);
                setCreateDate(activeDay.date);
                setFormOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              Create Class
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Week View / Day View */}
      {viewType !== "month" ? (
        <div
          className={`grid grid-cols-1 gap-3 ${
            viewType === "day" ? "max-w-xl" : "md:grid-cols-2 xl:grid-cols-7"
          }`}
        >
          {(viewType === "day" ? [activeDay] : DAYS).map((d) => {
            const dayClasses = visibleClasses.filter((c) => c.dayOfWeek === d.day);
            return (
              <Card key={d.day} className={d.day === "Fri" ? "border-[#075B55]" : ""}>
                <CardHeader className="p-3 pb-2">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-xs font-semibold">{d.label}</CardTitle>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingClass(null);
                        setCreateDay(d.day);
                        setCreateDate(d.date);
                        setFormOpen(true);
                      }}
                      className="rounded p-1 text-[#075B55] hover:bg-[#E8F3EF] cursor-pointer"
                      title="Add class on this day"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <CardDescription className="text-[11px]">{dayClasses.length} classes</CardDescription>
                </CardHeader>
                <CardContent className="p-3 pt-0 space-y-2.5">
                  {dayClasses.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-[#E4EAE5] py-6 text-center text-[11px] text-[#A3ADA8]">
                      No classes
                    </p>
                  ) : (
                    dayClasses.map((cls) => {
                      const avail = Math.max(0, cls.capacity - cls.bookedMemberIds.length);
                      return (
                        <div
                          key={cls.id}
                          className="rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-2.5 text-[11px] space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-mono font-semibold text-[#202C2B]">{cls.startTime}</span>
                            <StatusBadge status={cls.status} />
                          </div>
                          <p className="font-semibold text-[#202C2B]">{cls.title}</p>
                          <p className="text-[#84918D]">
                            {cls.trainerName} · {cls.durationMin}m
                          </p>
                          <div className="flex items-center justify-between">
                            <Badge variant="neutral">
                              {cls.bookedMemberIds.length}/{cls.capacity} ({avail} left)
                            </Badge>
                          </div>
                          <div className="flex items-center gap-1 pt-1">
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-6 px-1.5 text-[10px]"
                              onClick={() => {
                                setEditingClass(cls);
                                setFormOpen(true);
                              }}
                            >
                              <Edit3 className="h-3 w-3" />
                              Edit / Move
                            </Button>
                            {cls.status === "Scheduled" && (
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-6 px-1.5 text-[10px] text-[#D96C6C]"
                                onClick={() => {
                                  updateClassStatus(cls.id, "Cancelled");
                                  toast.info(`Cancelled "${cls.title}" session`);
                                }}
                              >
                                <XCircle className="h-3 w-3" />
                              </Button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <CalendarDays className="h-4 w-4 text-[#075B55]" />
              December 2026 Monthly Studio View
            </CardTitle>
            <CardDescription>Recurring weekly sessions mapped across December</CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
            {Array.from({ length: 28 }, (_, idx) => {
              const dayObj = DAYS[idx % 7];
              const dayClasses = visibleClasses.filter((c) => c.dayOfWeek === dayObj.day);
              return (
                <div key={idx} className="rounded-lg border border-[#E4EAE5] p-2.5 text-[11px] space-y-1">
                  <div className="flex justify-between font-semibold text-[#202C2B]">
                    <span>{idx + 1} Dec</span>
                    <span className="text-[#84918D]">{dayObj.day}</span>
                  </div>
                  {dayClasses.map((c) => (
                    <div key={c.id} className="truncate rounded bg-[#E8F3EF] px-1.5 py-0.5 text-[10px] font-medium text-[#EA580C]">
                      {c.startTime} {c.title}
                    </div>
                  ))}
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      <ClassFormDialog
        key={editingClass?.id ?? `${createDay}-${formOpen}`}
        open={formOpen}
        onOpenChange={setFormOpen}
        editingClass={editingClass}
        defaultDay={createDay}
        defaultDate={createDate}
      />
    </div>
  );
}
