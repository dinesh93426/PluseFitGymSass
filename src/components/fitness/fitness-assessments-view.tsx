"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRightLeft, ClipboardCheck, Edit3, Plus } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { SelectField } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { FitnessAssessment } from "@/types/gym";
import { formatDate } from "@/lib/format";
import { toast } from "sonner";

export function FitnessAssessmentsView() {
  const { activeGymId, filterByScope } = useTenantContext();
  const fitnessAssessments = useGymStore((s) => s.fitnessAssessments);
  const members = useGymStore((s) => s.members);
  const trainers = useGymStore((s) => s.trainers);
  const workoutPlans = useGymStore((s) => s.workoutPlans);
  const addFitnessAssessment = useGymStore((s) => s.addFitnessAssessment);
  const updateFitnessAssessment = useGymStore((s) => s.updateFitnessAssessment);

  const scopedMembers = useMemo(() => filterByScope(members), [filterByScope, members]);
  const scopedTrainers = useMemo(() => filterByScope(trainers), [filterByScope, trainers]);
  const gymAssessments = useMemo(
    () => fitnessAssessments.filter((f) => f.gymId === activeGymId || activeGymId === "gym-2"),
    [fitnessAssessments, activeGymId]
  );

  const [memberFilter, setMemberFilter] = useState("All");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<FitnessAssessment | null>(null);

  // Compare state
  const [compareOpen, setCompareOpen] = useState(false);
  const [compareA, setCompareA] = useState(gymAssessments[0]?.id ?? "");
  const [compareB, setCompareB] = useState(gymAssessments[1]?.id ?? gymAssessments[0]?.id ?? "");

  // Form fields
  const [memberId, setMemberId] = useState(scopedMembers[0]?.id ?? "");
  const [trainerId, setTrainerId] = useState(scopedTrainers[0]?.id ?? "");
  const [date, setDate] = useState("2026-12-11");
  const [nextDate, setNextDate] = useState("2027-01-11");
  const [fitnessGoal, setFitnessGoal] = useState("Muscle Gain");
  const [fitnessLevel, setFitnessLevel] = useState<FitnessAssessment["fitnessLevel"]>("Intermediate");
  const [weightKg, setWeightKg] = useState(74);
  const [bodyFatPct, setBodyFatPct] = useState(16);
  const [waistCm, setWaistCm] = useState(80);
  const [strengthScore, setStrengthScore] = useState("Bench 70kg × 8 · Squat 95kg × 6");
  const [cardioEndurance, setCardioEndurance] = useState("2.5 km in 14:30 min");
  const [flexibility, setFlexibility] = useState("Sit & Reach +5 cm");
  const [mobility, setMobility] = useState("Full squat depth achieved");
  const [observations, setObservations] = useState("");
  const [recPlanId, setRecPlanId] = useState(workoutPlans[0]?.id ?? "");

  const visibleAssessments = useMemo(
    () =>
      gymAssessments.filter((a) => memberFilter === "All" || a.memberId === memberFilter),
    [gymAssessments, memberFilter]
  );

  const openCreate = () => {
    setEditing(null);
    setMemberId(scopedMembers[0]?.id ?? "");
    setTrainerId(scopedTrainers[0]?.id ?? "");
    setDate("2026-12-11");
    setNextDate("2027-01-11");
    setObservations("");
    setFormOpen(true);
  };

  const openEdit = (a: FitnessAssessment) => {
    setEditing(a);
    setMemberId(a.memberId);
    setTrainerId(a.trainerId);
    setDate(a.date);
    setNextDate(a.nextAssessmentDate ?? "2027-01-11");
    setFitnessGoal(a.fitnessGoal);
    setFitnessLevel(a.fitnessLevel);
    setWeightKg(a.weightKg);
    setBodyFatPct(a.bodyFatPct);
    setWaistCm(a.waistCm);
    setStrengthScore(a.strengthScore);
    setCardioEndurance(a.cardioEndurance);
    setFlexibility(a.flexibility);
    setMobility(a.mobility);
    setObservations(a.observations);
    setRecPlanId(a.recommendedWorkoutPlanId ?? workoutPlans[0]?.id ?? "");
    setFormOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const mem = scopedMembers.find((m) => m.id === memberId) ?? scopedMembers[0];
    const tr = scopedTrainers.find((t) => t.id === trainerId) ?? scopedTrainers[0];
    const wp = workoutPlans.find((w) => w.id === recPlanId);
    if (!mem || !tr) return;

    const payload = {
      gymId: activeGymId,
      memberId: mem.id,
      memberName: mem.fullName,
      trainerId: tr.id,
      trainerName: tr.name,
      date,
      nextAssessmentDate: nextDate,
      fitnessGoal,
      fitnessLevel,
      weightKg,
      bodyFatPct,
      waistCm,
      strengthScore,
      cardioEndurance,
      flexibility,
      mobility,
      observations: observations.trim() || "Recorded baseline movement & endurance check.",
      recommendedWorkoutPlanId: wp?.id,
      recommendedWorkoutPlanName: wp?.name,
    };

    if (editing) {
      updateFitnessAssessment(editing.id, payload);
      toast.success(`Updated assessment for ${mem.fullName}`);
    } else {
      addFitnessAssessment(payload);
      toast.success(`Logged fitness assessment for ${mem.fullName}`);
    }
    setFormOpen(false);
  };

  const itemA = gymAssessments.find((a) => a.id === compareA);
  const itemB = gymAssessments.find((a) => a.id === compareB);

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="w-56">
              <SelectField
                value={memberFilter}
                onChange={(e) => setMemberFilter(e.target.value)}
                options={[
                  { label: "All Members", value: "All" },
                  ...scopedMembers.map((m) => ({ label: m.fullName, value: m.id })),
                ]}
              />
            </div>
            <span className="text-xs text-[#84918D]">
              Gym coach evaluations (non-medical prototype)
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setCompareOpen(true)} disabled={gymAssessments.length < 2}>
              <ArrowRightLeft className="h-4 w-4" />
              Compare Assessments
            </Button>
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" />
              New Assessment
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {visibleAssessments.map((fa) => (
          <Card key={fa.id}>
            <CardHeader className="pb-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/members/${fa.memberId}`} className="hover:text-[#075B55]">
                      <CardTitle className="text-base">{fa.memberName}</CardTitle>
                    </Link>
                    <Badge variant="default">{fa.fitnessGoal}</Badge>
                    <Badge variant="neutral">{fa.fitnessLevel}</Badge>
                  </div>
                  <CardDescription className="mt-0.5">
                    Assessed on {formatDate(fa.date)} by Coach {fa.trainerName}
                  </CardDescription>
                </div>
                <Button variant="ghost" size="sm" onClick={() => openEdit(fa)}>
                  <Edit3 className="h-3.5 w-3.5" />
                  Edit
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="grid grid-cols-3 gap-2 rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-2.5 text-center">
                <div>
                  <p className="text-[10px] text-[#84918D]">Weight</p>
                  <p className="font-semibold tabular-nums">{fa.weightKg} kg</p>
                </div>
                <div>
                  <p className="text-[10px] text-[#84918D]">Body Fat</p>
                  <p className="font-semibold tabular-nums">{fa.bodyFatPct}%</p>
                </div>
                <div>
                  <p className="text-[10px] text-[#84918D]">Waist</p>
                  <p className="font-semibold tabular-nums">{fa.waistCm} cm</p>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                <p>
                  <strong className="text-[#202C2B]">Strength:</strong> {fa.strengthScore}
                </p>
                <p>
                  <strong className="text-[#202C2B]">Cardio:</strong> {fa.cardioEndurance}
                </p>
                <p>
                  <strong className="text-[#202C2B]">Flexibility:</strong> {fa.flexibility}
                </p>
                <p>
                  <strong className="text-[#202C2B]">Mobility:</strong> {fa.mobility}
                </p>
              </div>
              <p className="rounded-lg bg-[#EEF2EA] p-2.5 text-[#84918D]">{fa.observations}</p>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#84918D]">
                <span>
                  Recommended Plan: <strong className="text-[#202C2B]">{fa.recommendedWorkoutPlanName ?? "Custom"}</strong>
                </span>
                {fa.nextAssessmentDate ? (
                  <span className="inline-flex items-center gap-1 text-[#075B55] font-medium">
                    <ClipboardCheck className="h-3.5 w-3.5" />
                    Next: {formatDate(fa.nextAssessmentDate)}
                  </span>
                ) : null}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Create / Edit Assessment Modal */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-w-2xl max-h-[88vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit Fitness Assessment" : "Record Fitness Assessment"}</DialogTitle>
            <DialogDescription>
              Log coach observations, strength/cardio benchmarks, and schedule next review (non-medical).
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Member</Label>
                <SelectField
                  value={memberId}
                  onChange={(e) => setMemberId(e.target.value)}
                  options={scopedMembers.map((m) => ({ label: m.fullName, value: m.id }))}
                />
              </div>
              <div className="space-y-1">
                <Label>Assigned Trainer</Label>
                <SelectField
                  value={trainerId}
                  onChange={(e) => setTrainerId(e.target.value)}
                  options={scopedTrainers.map((t) => ({ label: t.name, value: t.id }))}
                />
              </div>
              <div className="space-y-1">
                <Label>Assessment Date</Label>
                <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
              </div>
              <div className="space-y-1">
                <Label>Next Assessment Scheduled</Label>
                <Input type="date" value={nextDate} onChange={(e) => setNextDate(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Fitness Goal</Label>
                <Input value={fitnessGoal} onChange={(e) => setFitnessGoal(e.target.value)} required />
              </div>
              <div className="space-y-1">
                <Label>Current Fitness Level</Label>
                <SelectField
                  value={fitnessLevel}
                  onChange={(e) => setFitnessLevel(e.target.value as FitnessAssessment["fitnessLevel"])}
                  options={["Beginner", "Intermediate", "Advanced"].map((l) => ({ label: l, value: l }))}
                />
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label>Weight (kg)</Label>
                <Input type="number" step="0.1" value={weightKg} onChange={(e) => setWeightKg(Number(e.target.value))} />
              </div>
              <div className="space-y-1">
                <Label>Body Fat (%)</Label>
                <Input type="number" step="0.1" value={bodyFatPct} onChange={(e) => setBodyFatPct(Number(e.target.value))} />
              </div>
              <div className="space-y-1">
                <Label>Waist (cm)</Label>
                <Input type="number" value={waistCm} onChange={(e) => setWaistCm(Number(e.target.value))} />
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Strength Assessment</Label>
                <Input value={strengthScore} onChange={(e) => setStrengthScore(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Cardio Endurance</Label>
                <Input value={cardioEndurance} onChange={(e) => setCardioEndurance(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Flexibility</Label>
                <Input value={flexibility} onChange={(e) => setFlexibility(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Mobility</Label>
                <Input value={mobility} onChange={(e) => setMobility(e.target.value)} />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Recommended Workout Plan</Label>
              <SelectField
                value={recPlanId}
                onChange={(e) => setRecPlanId(e.target.value)}
                options={workoutPlans.map((w) => ({ label: w.name, value: w.id }))}
              />
            </div>
            <div className="space-y-1">
              <Label>Trainer Observations</Label>
              <Textarea rows={2} value={observations} onChange={(e) => setObservations(e.target.value)} />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">{editing ? "Save Assessment" : "Save Assessment"}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Compare Assessments Modal */}
      <Dialog open={compareOpen} onOpenChange={setCompareOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Compare Fitness Assessments</DialogTitle>
            <DialogDescription>Side-by-side comparison between two assessment dates</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <SelectField
                value={compareA}
                onChange={(e) => setCompareA(e.target.value)}
                options={gymAssessments.map((a) => ({
                  label: `${a.memberName} · ${formatDate(a.date)}`,
                  value: a.id,
                }))}
              />
              <SelectField
                value={compareB}
                onChange={(e) => setCompareB(e.target.value)}
                options={gymAssessments.map((a) => ({
                  label: `${a.memberName} · ${formatDate(a.date)}`,
                  value: a.id,
                }))}
              />
            </div>
            {itemA && itemB ? (
              <div className="grid grid-cols-3 gap-2 rounded-xl border border-[#E4EAE5] p-4">
                <div className="font-semibold text-[#84918D]">Metric</div>
                <div className="font-semibold text-[#202C2B]">{formatDate(itemA.date)}</div>
                <div className="font-semibold text-[#202C2B]">{formatDate(itemB.date)}</div>

                <div className="text-[#84918D]">Weight</div>
                <div>{itemA.weightKg} kg</div>
                <div>{itemB.weightKg} kg ({(itemA.weightKg - itemB.weightKg).toFixed(1)} kg diff)</div>

                <div className="text-[#84918D]">Body Fat %</div>
                <div>{itemA.bodyFatPct}%</div>
                <div>{itemB.bodyFatPct}% ({(itemA.bodyFatPct - itemB.bodyFatPct).toFixed(1)}% diff)</div>

                <div className="text-[#84918D]">Waist</div>
                <div>{itemA.waistCm} cm</div>
                <div>{itemB.waistCm} cm</div>

                <div className="text-[#84918D]">Strength</div>
                <div>{itemA.strengthScore}</div>
                <div>{itemB.strengthScore}</div>
              </div>
            ) : null}
            <div className="flex justify-end">
              <Button variant="outline" onClick={() => setCompareOpen(false)}>
                Close
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
