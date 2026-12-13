"use client";

import React, { useState } from "react";
import { Award, Calendar, Dumbbell, Mail, Phone, Plus } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SelectField } from "@/components/ui/select";
import { StatusBadge } from "@/components/shared/status-badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useGymStore } from "@/store/useGymStore";
import { Member, TrainerSpecialization } from "@/types/gym";
import { formatDate, getInitials } from "@/lib/format";
import { toast } from "sonner";

export function PortalTrainer({ member }: { member: Member }) {
  const trainers = useGymStore((s) => s.trainers);
  const trainerSessions = useGymStore((s) => s.trainerSessions);
  const scheduleTrainerSession = useGymStore((s) => s.scheduleTrainerSession);

  const trainer = trainers.find((t) => t.id === member.assignedTrainerId) ?? trainers[0];
  const [reqOpen, setReqOpen] = useState(false);
  const [reqDate, setReqDate] = useState("2026-12-12");
  const [reqTime, setReqTime] = useState("11:00");
  const [reqType, setReqType] = useState<TrainerSpecialization>("Personal Training");

  if (!trainer) return null;

  const mySessions = trainerSessions.filter(
    (s) => s.memberId === member.id && s.trainerId === trainer.id
  );
  const upcoming = mySessions.filter((s) => s.status === "Scheduled");
  const history = mySessions.filter((s) => s.status !== "Scheduled");

  const handleRequestSession = (e: React.FormEvent) => {
    e.preventDefault();
    const res = scheduleTrainerSession({
      gymId: member.gymId,
      branchId: member.branchId,
      trainerId: trainer.id,
      trainerName: trainer.name,
      memberId: member.id,
      memberName: member.fullName,
      date: reqDate,
      startTime: reqTime,
      durationMin: 60,
      sessionType: reqType,
      status: "Scheduled",
      notes: "Requested via Member Portal (Demo)",
    });
    if (!res.ok) {
      toast.error(res.message);
      return;
    }
    toast.success(`1-on-1 session requested with ${trainer.name} on ${reqDate} at ${reqTime}`);
    setReqOpen(false);
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#202C2B] text-base font-bold text-white">
              {getInitials(trainer.name)}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-bold text-[#202C2B]">{trainer.name}</h2>
                <Badge variant="default">{trainer.rating} ★</Badge>
              </div>
              <p className="text-xs text-[#84918D]">
                {trainer.specialty} · {trainer.experienceYears} years experience
              </p>
              <div className="mt-1.5 flex flex-wrap gap-3 text-xs text-[#202C2B]">
                <span className="inline-flex items-center gap-1">
                  <Phone className="h-3.5 w-3.5 text-[#075B55]" />
                  {trainer.phone}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Mail className="h-3.5 w-3.5 text-[#075B55]" />
                  {trainer.email}
                </span>
              </div>
            </div>
          </div>

          <Button onClick={() => setReqOpen(true)}>
            <Plus className="h-4 w-4" />
            Request 1-on-1 Session
          </Button>
        </CardContent>
      </Card>

      <div className="flex flex-wrap gap-2">
        {(trainer.specializations ?? trainer.certifications).map((tag) => (
          <Badge key={tag} variant="neutral">
            <Award className="mr-1 h-3 w-3 text-[#075B55]" />
            {tag}
          </Badge>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Calendar className="h-4 w-4 text-[#075B55]" />
              Upcoming Training Sessions
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            {upcoming.length === 0 ? (
              <p className="py-4 text-center text-[#84918D]">No upcoming PT sessions scheduled.</p>
            ) : (
              upcoming.map((s) => (
                <div key={s.id} className="flex items-center justify-between rounded-lg border border-[#E4EAE5] p-3">
                  <div>
                    <p className="font-semibold text-[#202C2B]">{s.sessionType}</p>
                    <p className="text-[#84918D]">
                      {formatDate(s.date)} at {s.startTime} ({s.durationMin}m)
                    </p>
                  </div>
                  <StatusBadge status={s.status} />
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Dumbbell className="h-4 w-4 text-[#075B55]" />
              Training Session History
            </CardTitle>
            <CardDescription>Completed &amp; past sessions</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            {history.length === 0 ? (
              <p className="py-4 text-center text-[#84918D]">No past sessions recorded.</p>
            ) : (
              history.map((s) => (
                <div key={s.id} className="flex items-center justify-between rounded-lg bg-[#EEF2EA] p-3">
                  <div>
                    <p className="font-semibold text-[#202C2B]">{s.sessionType}</p>
                    <p className="text-[#84918D]">
                      {formatDate(s.date)} · {s.notes || "Completed"}
                    </p>
                  </div>
                  <StatusBadge status={s.status} />
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <Dialog open={reqOpen} onOpenChange={setReqOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Request Session with {trainer.name}</DialogTitle>
            <DialogDescription>Simulated booking with trainer slot conflict protection</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleRequestSession} className="space-y-3 text-xs">
            <div className="space-y-1">
              <Label>Preferred Date</Label>
              <Input type="date" value={reqDate} onChange={(e) => setReqDate(e.target.value)} required />
            </div>
            <div className="space-y-1">
              <Label>Preferred Time</Label>
              <Input type="time" value={reqTime} onChange={(e) => setReqTime(e.target.value)} required />
            </div>
            <div className="space-y-1">
              <Label>Session Focus</Label>
              <SelectField
                value={reqType}
                onChange={(e) => setReqType(e.target.value as TrainerSpecialization)}
                options={[
                  "Personal Training",
                  "Strength & Conditioning",
                  "Weight Training",
                  "Weight Loss",
                  "Functional Training",
                ].map((o) => ({ label: o, value: o }))}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setReqOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">Submit Request</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
