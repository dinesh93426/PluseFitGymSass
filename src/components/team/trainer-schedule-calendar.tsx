"use client";

import React, { useMemo, useState } from "react";
import { Calendar, CheckCircle2, Clock, Plus, RefreshCw, XCircle } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SelectField } from "@/components/ui/select";
import { StatusBadge } from "@/components/shared/status-badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { TrainerSession, TrainerSpecialization } from "@/types/gym";
import { toast } from "sonner";

const WEEK_DAYS = [
  { date: "2026-12-07", label: "Mon, 07 Dec" },
  { date: "2026-12-08", label: "Tue, 08 Dec" },
  { date: "2026-12-09", label: "Wed, 09 Dec" },
  { date: "2026-12-10", label: "Thu, 10 Dec" },
  { date: "2026-12-11", label: "Fri, 11 Dec (Today)" },
  { date: "2026-12-12", label: "Sat, 12 Dec" },
  { date: "2026-12-13", label: "Sun, 13 Dec" },
];

const SPECIALIZATIONS: TrainerSpecialization[] = [
  "Weight Training",
  "Strength & Conditioning",
  "Weight Loss",
  "Yoga",
  "CrossFit",
  "Cardio",
  "Functional Training",
  "Personal Training",
];

const AVAILABLE_SLOTS = ["06:00", "07:00", "08:00", "09:00", "10:00", "16:30", "17:30", "18:00", "19:00"];

export function TrainerScheduleCalendar() {
  const { activeGymId, filterByScope } = useTenantContext();
  const trainers = useGymStore((s) => s.trainers);
  const members = useGymStore((s) => s.members);
  const trainerSessions = useGymStore((s) => s.trainerSessions);
  const scheduleTrainerSession = useGymStore((s) => s.scheduleTrainerSession);
  const updateTrainerSession = useGymStore((s) => s.updateTrainerSession);

  const scopedTrainers = useMemo(() => filterByScope(trainers), [filterByScope, trainers]);
  const scopedMembers = useMemo(() => filterByScope(members), [filterByScope, members]);
  const scopedSessions = useMemo(() => filterByScope(trainerSessions), [filterByScope, trainerSessions]);

  const [trainerFilter, setTrainerFilter] = useState("All");
  const [modalOpen, setModalOpen] = useState(false);
  const [rescheduleTarget, setRescheduleTarget] = useState<TrainerSession | null>(null);

  const [formTrainerId, setFormTrainerId] = useState(scopedTrainers[0]?.id ?? "");
  const [formMemberId, setFormMemberId] = useState(scopedMembers[0]?.id ?? "");
  const [formDate, setFormDate] = useState("2026-12-11");
  const [formTime, setFormTime] = useState("10:00");
  const [formDuration, setFormDuration] = useState(60);
  const [formType, setFormType] = useState<TrainerSpecialization>("Personal Training");

  const [reschedDate, setReschedDate] = useState("2026-12-12");
  const [reschedTime, setReschedTime] = useState("11:00");

  const visibleSessions = useMemo(
    () =>
      scopedSessions.filter((s) => trainerFilter === "All" || s.trainerId === trainerFilter),
    [scopedSessions, trainerFilter]
  );

  const handleSchedule = (e: React.FormEvent) => {
    e.preventDefault();
    const tr = scopedTrainers.find((t) => t.id === formTrainerId) ?? scopedTrainers[0];
    const mem = scopedMembers.find((m) => m.id === formMemberId) ?? scopedMembers[0];
    if (!tr || !mem) return;

    const res = scheduleTrainerSession({
      gymId: activeGymId,
      branchId: tr.branchId,
      trainerId: tr.id,
      trainerName: tr.name,
      memberId: mem.id,
      memberName: mem.fullName,
      date: formDate,
      startTime: formTime,
      durationMin: formDuration,
      sessionType: formType,
      status: "Scheduled",
    });

    if (!res.ok) {
      toast.error(res.message);
      return;
    }
    toast.info("This PT session is demo-only and is not saved to the database.");
    setModalOpen(false);
  };

  const handleReschedule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!rescheduleTarget) return;
    const res = updateTrainerSession(rescheduleTarget.id, {
      date: reschedDate,
      startTime: reschedTime,
      status: "Scheduled",
    });
    if (!res.ok) {
      toast.error(res.message);
      return;
    }
    toast.info("This PT session reschedule is demo-only and is not saved to the database.");
    setRescheduleTarget(null);
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#202C2B]">
              <Calendar className="h-4 w-4 text-[#075B55]" />
              Weekly PT Schedule (Demo only — not saved)
            </div>
            <div className="w-52">
              <SelectField
                value={trainerFilter}
                onChange={(e) => setTrainerFilter(e.target.value)}
                options={[
                  { label: "All Trainers", value: "All" },
                  ...scopedTrainers.map((t) => ({ label: t.name, value: t.id })),
                ]}
              />
            </div>
          </div>
          <Button onClick={() => setModalOpen(true)}>
            <Plus className="h-4 w-4" />
            Schedule Training Session (Demo)
          </Button>
        </CardContent>
      </Card>

      {/* Weekly Grid */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-7">
        {WEEK_DAYS.map((day) => {
          const daySessions = visibleSessions
            .filter((s) => s.date === day.date)
            .sort((a, b) => a.startTime.localeCompare(b.startTime));
          const bookedTimes = new Set(
            daySessions.filter((s) => s.status !== "Cancelled").map((s) => s.startTime)
          );
          const openSlots = AVAILABLE_SLOTS.filter((slot) => !bookedTimes.has(slot)).slice(0, 3);

          return (
            <Card key={day.date} className={day.date === "2026-12-11" ? "border-[#075B55]" : ""}>
              <CardHeader className="p-3 pb-2">
                <CardTitle className="text-xs font-semibold">{day.label}</CardTitle>
                <CardDescription className="text-[11px]">
                  {daySessions.length} session{daySessions.length === 1 ? "" : "s"}
                </CardDescription>
              </CardHeader>
              <CardContent className="p-3 pt-0 space-y-2.5">
                {daySessions.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-[#E4EAE5] py-4 text-center text-[11px] text-[#A3ADA8]">
                    No bookings
                  </p>
                ) : (
                  daySessions.map((sess) => (
                    <div
                      key={sess.id}
                      className="rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-2.5 text-[11px] space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-mono font-semibold text-[#202C2B]">
                          {sess.startTime} ({sess.durationMin}m)
                        </span>
                        <StatusBadge status={sess.status} />
                      </div>
                      <p className="font-semibold text-[#202C2B] truncate">{sess.memberName}</p>
                      <p className="text-[#84918D] truncate">{sess.trainerName}</p>
                      <Badge variant="neutral">{sess.sessionType}</Badge>
                      {sess.status === "Scheduled" ? (
                        <div className="flex items-center gap-1 pt-1">
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-6 px-1.5 text-[10px] text-[#27845C]"
                            onClick={() => {
                              updateTrainerSession(sess.id, { status: "Completed" });
                              toast.info("PT session updates are demo-only and are not saved to the database.");
                            }}
                          >
                            <CheckCircle2 className="h-3 w-3" />
                            Done
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-6 px-1.5 text-[10px]"
                            onClick={() => {
                              setReschedDate(sess.date);
                              setReschedTime(sess.startTime);
                              setRescheduleTarget(sess);
                            }}
                          >
                            <RefreshCw className="h-3 w-3" />
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-6 px-1.5 text-[10px] text-[#D96C6C]"
                            onClick={() => {
                              updateTrainerSession(sess.id, { status: "Cancelled" });
                              toast.info("PT session cancellation is demo-only and is not saved to the database.");
                            }}
                          >
                            <XCircle className="h-3 w-3" />
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  ))
                )}

                <div className="border-t border-[#EEF2EA] pt-2">
                  <p className="text-[10px] font-medium text-[#84918D]">Open Slots</p>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {openSlots.map((slot) => (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => {
                          setFormDate(day.date);
                          setFormTime(slot);
                          setModalOpen(true);
                        }}
                        className="rounded border border-[#E4EAE5] bg-white px-1.5 py-0.5 font-mono text-[10px] text-[#202C2B] hover:border-[#075B55] hover:text-[#075B55] cursor-pointer"
                      >
                        +{slot}
                      </button>
                    ))}
                  </div>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Trainer Availability Strip */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Trainer Availability & Slot Capacity</CardTitle>
          <CardDescription>Preventing overlapping bookings automatically for every coach</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {scopedTrainers.map((tr) => {
            const upcomingCount = scopedSessions.filter(
              (s) => s.trainerId === tr.id && s.status === "Scheduled"
            ).length;
            return (
              <div key={tr.id} className="rounded-lg border border-[#E4EAE5] p-3 text-xs space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#202C2B]">{tr.name}</span>
                  <StatusBadge status={tr.status} />
                </div>
                <p className="text-[#84918D]">{tr.specialty}</p>
                <p className="flex items-center gap-1 pt-1 text-[11px] text-[#202C2B]">
                  <Clock className="h-3 w-3 text-[#075B55]" />
                  {upcomingCount} scheduled · {tr.activeClients}/{tr.maxClients} PT clients
                </p>
              </div>
            );
          })}
        </CardContent>
      </Card>

      {/* Schedule Modal */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Schedule Personal Training Session</DialogTitle>
            <DialogDescription>
              Overlapping time slots for the same trainer are automatically blocked.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSchedule} className="space-y-3">
            <div className="space-y-1">
              <Label>Trainer</Label>
              <SelectField
                value={formTrainerId}
                onChange={(e) => setFormTrainerId(e.target.value)}
                options={scopedTrainers.map((t) => ({ label: `${t.name} (${t.specialty})`, value: t.id }))}
              />
            </div>
            <div className="space-y-1">
              <Label>Assign Member</Label>
              <SelectField
                value={formMemberId}
                onChange={(e) => setFormMemberId(e.target.value)}
                options={scopedMembers.map((m) => ({ label: `${m.fullName} (${m.memberCode})`, value: m.id }))}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Date</Label>
                <Input type="date" value={formDate} onChange={(e) => setFormDate(e.target.value)} required />
              </div>
              <div className="space-y-1">
                <Label>Start Time</Label>
                <Input type="time" value={formTime} onChange={(e) => setFormTime(e.target.value)} required />
              </div>
              <div className="space-y-1">
                <Label>Duration (Min)</Label>
                <SelectField
                  value={String(formDuration)}
                  onChange={(e) => setFormDuration(Number(e.target.value))}
                  options={[
                    { label: "30 mins", value: "30" },
                    { label: "45 mins", value: "45" },
                    { label: "60 mins", value: "60" },
                    { label: "90 mins", value: "90" },
                  ]}
                />
              </div>
              <div className="space-y-1">
                <Label>Session Type</Label>
                <SelectField
                  value={formType}
                  onChange={(e) => setFormType(e.target.value as TrainerSpecialization)}
                  options={SPECIALIZATIONS.map((sp) => ({ label: sp, value: sp }))}
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">Confirm Booking</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Reschedule Modal */}
      <Dialog open={Boolean(rescheduleTarget)} onOpenChange={(o) => !o && setRescheduleTarget(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Reschedule PT Session</DialogTitle>
            <DialogDescription>
              {rescheduleTarget?.memberName} with {rescheduleTarget?.trainerName}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleReschedule} className="space-y-3">
            <div className="space-y-1">
              <Label>New Date</Label>
              <Input type="date" value={reschedDate} onChange={(e) => setReschedDate(e.target.value)} required />
            </div>
            <div className="space-y-1">
              <Label>New Start Time</Label>
              <Input type="time" value={reschedTime} onChange={(e) => setReschedTime(e.target.value)} required />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setRescheduleTarget(null)}>
                Cancel
              </Button>
              <Button type="submit">Update Slot</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
