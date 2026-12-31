"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Award, Calendar, Dumbbell, UserCog } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { SelectField } from "@/components/ui/select";
import { StatusBadge } from "@/components/shared/status-badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { GymClass } from "@/types/gym";
import { toast } from "sonner";

export function TrainerClassesView() {
  const { filterByScope, getBranchName } = useTenantContext();
  const trainers = useGymStore((s) => s.trainers);
  const classes = useGymStore((s) => s.classes);
  const assignClassTrainer = useGymStore((s) => s.assignClassTrainer);

  const scopedTrainers = useMemo(() => filterByScope(trainers), [filterByScope, trainers]);
  const scopedClasses = useMemo(() => filterByScope(classes), [filterByScope, classes]);

  const [reassignClass, setReassignClass] = useState<GymClass | null>(null);
  const [newTrainerId, setNewTrainerId] = useState("");

  const handleAssignTrainer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reassignClass) return;
    const tr = scopedTrainers.find((t) => t.id === newTrainerId);
    if (!tr) return;
    const res = assignClassTrainer(reassignClass.id, tr.id, tr.name);
    if (!res.ok) {
      toast.error(res.message);
      return;
    }
    toast.success(`Assigned ${tr.name} to "${reassignClass.title}"`);
    setReassignClass(null);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {scopedTrainers.map((tr) => {
          const trainerClasses = scopedClasses.filter((c) => c.trainerId === tr.id);
          const upcoming = trainerClasses.filter((c) => c.status === "Scheduled").length;
          const completed = trainerClasses.filter((c) => c.status === "Completed").length;
          const participants = trainerClasses.reduce((s, c) => s + c.bookedMemberIds.length, 0);
          const attended = trainerClasses.reduce((s, c) => s + c.attendedMemberIds.length, 0);
          const attendanceRate = participants ? Math.round((attended / participants) * 100) : 90;

          return (
            <Card key={tr.id}>
              <CardHeader className="pb-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <Link href={`/staff/${tr.id}`} className="hover:text-[#075B55]">
                      <CardTitle className="flex items-center gap-2 text-base">
                        <Dumbbell className="h-4 w-4 text-[#075B55]" />
                        {tr.name}
                      </CardTitle>
                    </Link>
                    <CardDescription>
                      {tr.specialty} · {getBranchName(tr.branchId)}
                    </CardDescription>
                  </div>
                  <StatusBadge status={tr.status} />
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-2 rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-2.5 text-center text-xs sm:grid-cols-4">
                  <div>
                    <p className="text-[10px] text-[#84918D]">Assigned</p>
                    <p className="font-semibold tabular-nums">{trainerClasses.length}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-[#84918D]">Upcoming</p>
                    <p className="font-semibold tabular-nums text-[#075B55]">{upcoming}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-[#84918D]">Completed</p>
                    <p className="font-semibold tabular-nums">{completed}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-[#84918D]">Attendance</p>
                    <p className="font-semibold tabular-nums text-[#27845C]">{attendanceRate}%</p>
                  </div>
                </div>

                <div className="space-y-2 text-xs">
                  <p className="font-semibold text-[#202C2B]">Assigned Group Classes ({participants} participants)</p>
                  {trainerClasses.length === 0 ? (
                    <p className="text-[#84918D]">No group classes currently assigned.</p>
                  ) : (
                    trainerClasses.map((cls) => (
                      <div
                        key={cls.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-[#E4EAE5] px-3 py-2"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-[#202C2B] truncate">{cls.title}</span>
                            <Badge variant="neutral">{cls.category}</Badge>
                          </div>
                          <p className="text-[11px] text-[#84918D]">
                            <Calendar className="mr-1 inline h-3 w-3" />
                            {cls.dayOfWeek} · {cls.startTime} · {cls.bookedMemberIds.length}/{cls.capacity} booked
                          </p>
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2 text-xs"
                          onClick={() => {
                            setReassignClass(cls);
                            setNewTrainerId(cls.trainerId);
                          }}
                        >
                          <UserCog className="h-3 w-3" />
                          Change
                        </Button>
                      </div>
                    ))
                  )}
                </div>

                <div className="flex items-center justify-between text-[11px] text-[#84918D]">
                  <span className="inline-flex items-center gap-1">
                    <Award className="h-3.5 w-3.5 text-[#075B55]" />
                    Rating {tr.rating} ★ (Demo)
                  </span>
                  <Link href={`/staff/${tr.id}`} className="font-medium text-[#075B55] hover:underline">
                    View Full Trainer Profile →
                  </Link>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Reassign Trainer Modal */}
      <Dialog open={Boolean(reassignClass)} onOpenChange={(o) => !o && setReassignClass(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Assign / Change Class Trainer</DialogTitle>
            <DialogDescription>
              {reassignClass?.title} ({reassignClass?.dayOfWeek} · {reassignClass?.startTime})
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAssignTrainer} className="space-y-3">
            <div className="space-y-1">
              <Label>Select Coach</Label>
              <SelectField
                value={newTrainerId}
                onChange={(e) => setNewTrainerId(e.target.value)}
                options={scopedTrainers.map((t) => ({ label: `${t.name} (${t.specialty})`, value: t.id }))}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setReassignClass(null)}>
                Cancel
              </Button>
              <Button type="submit">Assign Trainer</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
