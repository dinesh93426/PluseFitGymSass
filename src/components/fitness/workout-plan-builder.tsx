"use client";

import React, { useMemo, useState } from "react";
import {
  CalendarDays,
  Copy,
  Edit3,
  Eye,
  Plus,
  Trash2,
  UserCheck,
} from "lucide-react";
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
import { WorkoutPlan } from "@/types/gym";
import { toast } from "sonner";
import { ExerciseDetailModal, resolveAnimationKeyFromName } from "@/components/fitness/exercise-animation-modal";

const FITNESS_GOALS: WorkoutPlan["goal"][] = [
  "Weight Loss",
  "Muscle Gain",
  "Strength",
  "Endurance",
  "General Fitness",
  "Body Recomposition",
];

interface BuilderItem {
  day: string;
  exerciseName: string;
  sets: number;
  reps: string;
  restSec: number;
  durationMin: number;
}

export function WorkoutPlanBuilder() {
  const { activeGymId, filterByScope } = useTenantContext();
  const workoutPlans = useGymStore((s) => s.workoutPlans);
  const exercises = useGymStore((s) => s.exercises);
  const members = useGymStore((s) => s.members);
  const trainers = useGymStore((s) => s.trainers);
  const addWorkoutPlan = useGymStore((s) => s.addWorkoutPlan);
  const updateWorkoutPlan = useGymStore((s) => s.updateWorkoutPlan);
  const deleteWorkoutPlan = useGymStore((s) => s.deleteWorkoutPlan);
  const duplicateWorkoutPlan = useGymStore((s) => s.duplicateWorkoutPlan);
  const assignWorkoutToMember = useGymStore((s) => s.assignWorkoutToMember);

  const [goalFilter, setGoalFilter] = useState("All");
  const [builderOpen, setBuilderOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<WorkoutPlan | null>(null);
  const [previewPlan, setPreviewPlan] = useState<WorkoutPlan | null>(null);
  const [animModalIndex, setAnimModalIndex] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<WorkoutPlan | null>(null);

  // Assign modal
  const [assignTarget, setAssignTarget] = useState<WorkoutPlan | null>(null);
  const [assignMemberId, setAssignMemberId] = useState("");
  const [assignTrainerId, setAssignTrainerId] = useState("");
  const [assignInstructions, setAssignInstructions] = useState("");

  // Builder state
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [goal, setGoal] = useState<WorkoutPlan["goal"]>("Muscle Gain");
  const [level, setLevel] = useState<WorkoutPlan["level"]>("Intermediate");
  const [daysPerWeek, setDaysPerWeek] = useState(4);
  const [durationWeeks, setDurationWeeks] = useState(8);
  const [workoutDurationMin, setWorkoutDurationMin] = useState(60);
  const [trainerInstructions, setTrainerInstructions] = useState("");
  const [items, setItems] = useState<BuilderItem[]>([]);

  // Row adder
  const [addDay, setAddDay] = useState("Day 1");
  const [addExName, setAddExName] = useState(exercises[0]?.name ?? "Barbell Back Squat");
  const [addSets, setAddSets] = useState(4);
  const [addReps, setAddReps] = useState("8-12");
  const [addRest, setAddRest] = useState(90);
  const [addDur, setAddDur] = useState(12);

  const scopedMembers = useMemo(() => filterByScope(members), [filterByScope, members]);
  const scopedTrainers = useMemo(() => filterByScope(trainers), [filterByScope, trainers]);
  const gymPlans = useMemo(
    () =>
      workoutPlans.filter(
        (w) =>
          (w.gymId === activeGymId || activeGymId === "gym-2") &&
          (goalFilter === "All" || w.goal === goalFilter)
      ),
    [workoutPlans, activeGymId, goalFilter]
  );

  const openCreate = () => {
    setEditingPlan(null);
    setName("");
    setDescription("");
    setGoal("Muscle Gain");
    setLevel("Intermediate");
    setDaysPerWeek(4);
    setDurationWeeks(8);
    setWorkoutDurationMin(60);
    setTrainerInstructions("Focus on controlled form and progressive overload.");
    setItems([
      {
        day: "Day 1",
        exerciseName: exercises[0]?.name ?? "Barbell Back Squat",
        sets: 4,
        reps: "8-10",
        restSec: 90,
        durationMin: 12,
      },
    ]);
    setBuilderOpen(true);
  };

  const openEdit = (wp: WorkoutPlan) => {
    setEditingPlan(wp);
    setName(wp.name);
    setDescription(wp.description ?? "");
    setGoal(wp.goal);
    setLevel(wp.level);
    setDaysPerWeek(wp.daysPerWeek);
    setDurationWeeks(wp.durationWeeks);
    setWorkoutDurationMin(wp.workoutDurationMin ?? 60);
    setTrainerInstructions(wp.trainerInstructions ?? "");
    setItems(
      wp.exercises.map((ex) => ({
        day: ex.day,
        exerciseName: ex.exerciseName,
        sets: ex.sets,
        reps: ex.reps,
        restSec: ex.restSec,
        durationMin: ex.durationMin ?? 10,
      }))
    );
    setBuilderOpen(true);
  };

  const loadSevenDayTemplate = () => {
    setName((prev) => prev || "7-Day Strength & Conditioning Split");
    setDescription((prev) => prev || "Mon–Sat structured split with Sunday active recovery/rest.");
    setDaysPerWeek(6);
    setTrainerInstructions("Sunday: Rest & Recovery. Maintain controlled tempo and 60s rest between sets.");
    setItems([
      { day: "Monday (Chest + Triceps)", exerciseName: "Bench Press", sets: 3, reps: "12", restSec: 90, durationMin: 10 },
      { day: "Monday (Chest + Triceps)", exerciseName: "Incline Dumbbell Press", sets: 3, reps: "12", restSec: 75, durationMin: 10 },
      { day: "Monday (Chest + Triceps)", exerciseName: "Chest Fly", sets: 3, reps: "12", restSec: 60, durationMin: 8 },
      { day: "Monday (Chest + Triceps)", exerciseName: "Triceps Pushdown", sets: 3, reps: "12", restSec: 60, durationMin: 8 },
      { day: "Monday (Chest + Triceps)", exerciseName: "Triceps Extension", sets: 3, reps: "12", restSec: 60, durationMin: 8 },
      { day: "Tuesday (Back + Biceps)", exerciseName: "Lat Pulldown", sets: 3, reps: "12", restSec: 75, durationMin: 10 },
      { day: "Tuesday (Back + Biceps)", exerciseName: "Seated Cable Row", sets: 3, reps: "12", restSec: 75, durationMin: 10 },
      { day: "Tuesday (Back + Biceps)", exerciseName: "Dumbbell Row", sets: 3, reps: "12", restSec: 60, durationMin: 8 },
      { day: "Tuesday (Back + Biceps)", exerciseName: "Biceps Curl", sets: 3, reps: "12", restSec: 60, durationMin: 8 },
      { day: "Tuesday (Back + Biceps)", exerciseName: "Hammer Curl", sets: 3, reps: "12", restSec: 60, durationMin: 8 },
      { day: "Wednesday (Legs + Abs)", exerciseName: "Squats", sets: 3, reps: "12", restSec: 90, durationMin: 12 },
      { day: "Wednesday (Legs + Abs)", exerciseName: "Leg Press", sets: 3, reps: "12", restSec: 90, durationMin: 10 },
      { day: "Wednesday (Legs + Abs)", exerciseName: "Leg Extension", sets: 3, reps: "12", restSec: 60, durationMin: 8 },
      { day: "Wednesday (Legs + Abs)", exerciseName: "Leg Curl", sets: 3, reps: "12", restSec: 60, durationMin: 8 },
      { day: "Wednesday (Legs + Abs)", exerciseName: "Plank", sets: 3, reps: "30 sec", restSec: 45, durationMin: 5 },
      { day: "Thursday (Shoulders + Traps)", exerciseName: "Shoulder Press", sets: 3, reps: "12", restSec: 75, durationMin: 10 },
      { day: "Thursday (Shoulders + Traps)", exerciseName: "Lateral Raises", sets: 3, reps: "12", restSec: 60, durationMin: 8 },
      { day: "Thursday (Shoulders + Traps)", exerciseName: "Front Raises", sets: 3, reps: "12", restSec: 60, durationMin: 8 },
      { day: "Thursday (Shoulders + Traps)", exerciseName: "Shrugs", sets: 3, reps: "15", restSec: 60, durationMin: 8 },
      { day: "Friday (Upper Body)", exerciseName: "Push-ups", sets: 3, reps: "10", restSec: 60, durationMin: 8 },
      { day: "Friday (Upper Body)", exerciseName: "Lat Pulldown", sets: 3, reps: "12", restSec: 75, durationMin: 10 },
      { day: "Friday (Upper Body)", exerciseName: "Dumbbell Bench Press", sets: 3, reps: "12", restSec: 75, durationMin: 10 },
      { day: "Friday (Upper Body)", exerciseName: "Seated Cable Row", sets: 3, reps: "12", restSec: 60, durationMin: 8 },
      { day: "Friday (Upper Body)", exerciseName: "Biceps Curl", sets: 3, reps: "12", restSec: 60, durationMin: 8 },
      { day: "Saturday (Full Body + Cardio)", exerciseName: "Bodyweight Squats", sets: 3, reps: "15", restSec: 45, durationMin: 8 },
      { day: "Saturday (Full Body + Cardio)", exerciseName: "Push-ups", sets: 3, reps: "10", restSec: 45, durationMin: 6 },
      { day: "Saturday (Full Body + Cardio)", exerciseName: "Lunges", sets: 3, reps: "10", restSec: 45, durationMin: 8 },
      { day: "Saturday (Full Body + Cardio)", exerciseName: "Mountain Climber", sets: 3, reps: "30 sec", restSec: 45, durationMin: 6 },
    ]);
    toast.success("Loaded 7-day weekly split template (Mon–Sat + Sun Rest)");
  };

  const addItemToSplit = () => {
    if (!addExName) return;
    setItems((prev) => [
      ...prev,
      {
        day: addDay,
        exerciseName: addExName,
        sets: addSets,
        reps: addReps,
        restSec: addRest,
        durationMin: addDur,
      },
    ]);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || items.length === 0) {
      toast.error("Please enter a plan name and at least one exercise.");
      return;
    }
    if (editingPlan) {
      updateWorkoutPlan(editingPlan.id, {
        name: name.trim(),
        description: description.trim(),
        goal,
        level,
        daysPerWeek,
        durationWeeks,
        workoutDurationMin,
        trainerInstructions,
        exercises: items,
      });
      toast.success(`Updated workout plan "${name}"`);
    } else {
      addWorkoutPlan({
        gymId: activeGymId,
        name: name.trim(),
        description: description.trim(),
        goal,
        level,
        daysPerWeek,
        durationWeeks,
        workoutDurationMin,
        trainerInstructions,
        createdBy: scopedTrainers[0]?.name ?? "Coach Vikramjeet",
        exercises: items,
      });
      toast.success(`Created workout plan "${name}"`);
    }
    setBuilderOpen(false);
  };

  // Visual Weekly Planner days from first plan or selected preview
  const plannerPlan = previewPlan ?? gymPlans[0] ?? null;

  return (
    <div className="space-y-6">
      {/* Filter & Action Bar */}
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="w-52">
              <SelectField
                value={goalFilter}
                onChange={(e) => setGoalFilter(e.target.value)}
                options={[
                  { label: "All Fitness Goals", value: "All" },
                  ...FITNESS_GOALS.map((g) => ({ label: g, value: g })),
                ]}
              />
            </div>
            <span className="text-xs text-[#84918D]">{gymPlans.length} workout plans</span>
          </div>
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Create Workout Plan
          </Button>
        </CardContent>
      </Card>

      {/* Plans Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {gymPlans.map((wp) => (
          <Card key={wp.id} className="flex flex-col justify-between">
            <CardHeader>
              <div className="flex items-start justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant="default">{wp.goal}</Badge>
                  <Badge variant="neutral">{wp.level}</Badge>
                </div>
                <span className="text-xs font-medium text-[#84918D]">
                  {wp.daysPerWeek}d/wk · {wp.workoutDurationMin ?? 60}m
                </span>
              </div>
              <CardTitle className="mt-2 text-base">{wp.name}</CardTitle>
              <CardDescription>
                {wp.description || `${wp.durationWeeks} weeks · By ${wp.createdBy}`}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5 rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-3 max-h-40 overflow-y-auto">
                {wp.exercises.map((ex, idx) => (
                  <div key={idx} className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-medium text-[#202C2B]">
                      <span className="text-[#84918D]">{ex.day}:</span> {ex.exerciseName}
                    </span>
                    <span className="shrink-0 font-mono text-[11px] text-[#84918D]">
                      {ex.sets}×{ex.reps}
                    </span>
                  </div>
                ))}
              </div>
              <div className="flex items-center justify-between text-[11px] text-[#84918D]">
                <span>By {wp.createdBy}</span>
                <span>{wp.assignedMemberCount} members assigned</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  variant="outline"
                  size="sm"
                  className="flex-1"
                  onClick={() => {
                    setAssignMemberId(scopedMembers[0]?.id ?? "");
                    setAssignTrainerId(scopedTrainers[0]?.id ?? "");
                    setAssignInstructions(wp.trainerInstructions ?? "");
                    setAssignTarget(wp);
                  }}
                >
                  <UserCheck className="h-3.5 w-3.5" />
                  Assign
                </Button>
                <Button variant="outline" size="sm" onClick={() => setPreviewPlan(wp)} title="Visual Planner">
                  <Eye className="h-3.5 w-3.5" />
                </Button>
                <Button variant="outline" size="sm" onClick={() => openEdit(wp)} title="Edit">
                  <Edit3 className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  title="Duplicate"
                  onClick={() => {
                    duplicateWorkoutPlan(wp.id);
                    toast.success(`Duplicated "${wp.name}"`);
                  }}
                >
                  <Copy className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="text-[#D96C6C] hover:text-[#D96C6C]"
                  title="Delete"
                  onClick={() => setDeleteTarget(wp)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Visual Weekly Workout Planner */}
      {plannerPlan ? (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CalendarDays className="h-4 w-4 text-[#075B55]" />
                <CardTitle className="text-base">
                  Visual Weekly Workout Planner — {plannerPlan.name}
                </CardTitle>
              </div>
              <Badge variant="default">
                {plannerPlan.daysPerWeek} Training Days · {plannerPlan.durationWeeks} Weeks
              </Badge>
            </div>
            <CardDescription>
              {plannerPlan.trainerInstructions || "Structured weekly split organized by training day"}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-5">
              {Array.from(new Set(plannerPlan.exercises.map((e) => e.day))).map((dayLabel) => {
                const dayExercises = plannerPlan.exercises.filter((e) => e.day === dayLabel);
                return (
                  <div key={dayLabel} className="rounded-xl border border-[#E4EAE5] bg-[#EEF2EA] p-3 space-y-2">
                    <p className="text-xs font-bold text-[#202C2B]">{dayLabel}</p>
                    {dayExercises.map((ex, idx) => {
                      const flatIdx = plannerPlan.exercises.indexOf(ex);
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setAnimModalIndex(flatIdx >= 0 ? flatIdx : 0)}
                          className="w-full rounded-lg border border-[#E4EAE5] bg-white p-2.5 text-left text-[11px] space-y-1 transition-colors hover:border-[#075B55] hover:bg-[#F7FAF8] cursor-pointer"
                        >
                          <p className="font-semibold text-[#075B55] underline-offset-2 hover:underline">
                            {ex.exerciseName}
                          </p>
                          <div className="flex justify-between font-mono text-[#84918D]">
                            <span>
                              {ex.sets} × {ex.reps}
                            </span>
                            <span>Rest {ex.restSec}s</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      ) : null}

      {/* Create / Edit Workout Plan Modal */}
      <Dialog open={builderOpen} onOpenChange={setBuilderOpen}>
        <DialogContent className="max-w-3xl max-h-[88vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingPlan ? "Edit Workout Plan" : "Build Workout Plan"}</DialogTitle>
            <DialogDescription>
              Configure goals, duration, weekly frequency, day-by-day exercises, and coaching instructions.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1 sm:col-span-2">
                <Label>Plan Name *</Label>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., 4-Day Body Recomposition Split"
                  required
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label>Description</Label>
                <Input
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Target outcomes & split philosophy..."
                />
              </div>
              <div className="space-y-1">
                <Label>Fitness Goal</Label>
                <SelectField
                  value={goal}
                  onChange={(e) => setGoal(e.target.value as WorkoutPlan["goal"])}
                  options={FITNESS_GOALS.map((g) => ({ label: g, value: g }))}
                />
              </div>
              <div className="space-y-1">
                <Label>Experience Level</Label>
                <SelectField
                  value={level}
                  onChange={(e) => setLevel(e.target.value as WorkoutPlan["level"])}
                  options={["Beginner", "Intermediate", "Advanced"].map((l) => ({ label: l, value: l }))}
                />
              </div>
              <div className="grid grid-cols-3 gap-2 sm:col-span-2">
                <div className="space-y-1">
                  <Label>Days / Week</Label>
                  <Input
                    type="number"
                    min={1}
                    max={7}
                    value={daysPerWeek}
                    onChange={(e) => setDaysPerWeek(Number(e.target.value) || 4)}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Program Weeks</Label>
                  <Input
                    type="number"
                    min={1}
                    max={24}
                    value={durationWeeks}
                    onChange={(e) => setDurationWeeks(Number(e.target.value) || 8)}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Workout Min</Label>
                  <Input
                    type="number"
                    min={15}
                    max={150}
                    value={workoutDurationMin}
                    onChange={(e) => setWorkoutDurationMin(Number(e.target.value) || 60)}
                  />
                </div>
              </div>
            </div>

            {/* Add Exercise Row */}
            <div className="rounded-xl border border-[#E4EAE5] bg-[#EEF2EA] p-3 space-y-3">
              <p className="text-xs font-semibold text-[#202C2B]">Add Exercises to Weekly Split</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-8">
                <SelectField
                  value={addDay}
                  onChange={(e) => setAddDay(e.target.value)}
                  options={["Day 1", "Day 2", "Day 3", "Day 4", "Day 5", "Day 6"].map((d) => ({
                    label: d,
                    value: d,
                  }))}
                />
                <div className="sm:col-span-2">
                  <SelectField
                    value={addExName}
                    onChange={(e) => setAddExName(e.target.value)}
                    options={exercises.map((ex) => ({ label: ex.name, value: ex.name }))}
                  />
                </div>
                <Input
                  type="number"
                  value={addSets}
                  onChange={(e) => setAddSets(Number(e.target.value) || 3)}
                  placeholder="Sets"
                  aria-label="Sets"
                />
                <Input value={addReps} onChange={(e) => setAddReps(e.target.value)} placeholder="Reps" aria-label="Reps" />
                <Input
                  type="number"
                  value={addRest}
                  onChange={(e) => setAddRest(Number(e.target.value) || 60)}
                  placeholder="Rest (s)"
                  aria-label="Rest seconds"
                />
                <Input
                  type="number"
                  value={addDur}
                  onChange={(e) => setAddDur(Number(e.target.value) || 10)}
                  placeholder="Min"
                  aria-label="Duration minutes"
                />
                <Button type="button" variant="outline" onClick={addItemToSplit}>
                  <Plus className="h-3.5 w-3.5" />
                  Add
                </Button>
              </div>

              <div className="space-y-1.5 max-h-44 overflow-y-auto">
                {items.map((it, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between rounded-lg border border-[#E4EAE5] bg-white px-3 py-1.5 text-xs"
                  >
                    <span>
                      <strong>{it.day}</strong> · {it.exerciseName} ({it.sets}×{it.reps}, {it.restSec}s rest,{" "}
                      {it.durationMin}m)
                    </span>
                    <button
                      type="button"
                      onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-[#D96C6C] hover:underline cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <Label>Trainer Instructions</Label>
              <Textarea
                rows={2}
                value={trainerInstructions}
                onChange={(e) => setTrainerInstructions(e.target.value)}
                placeholder="Warm-up notes, RPE targets, tempo guidance..."
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button type="button" variant="outline" size="sm" onClick={loadSevenDayTemplate}>
                Load 7-Day Split Template
              </Button>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setBuilderOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit">{editingPlan ? "Save Changes" : "Save Workout Plan"}</Button>
              </div>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Assign Plan Modal */}
      <Dialog open={Boolean(assignTarget)} onOpenChange={(o) => !o && setAssignTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Assign Workout Plan to Member</DialogTitle>
            <DialogDescription>{assignTarget?.name}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label>Select Member</Label>
              <SelectField
                value={assignMemberId}
                onChange={(e) => setAssignMemberId(e.target.value)}
                options={scopedMembers.map((m) => ({ label: `${m.fullName} (${m.memberCode})`, value: m.id }))}
              />
            </div>
            <div className="space-y-1">
              <Label>Assign Trainer</Label>
              <SelectField
                value={assignTrainerId}
                onChange={(e) => setAssignTrainerId(e.target.value)}
                options={scopedTrainers.map((t) => ({ label: t.name, value: t.id }))}
              />
            </div>
            <div className="space-y-1">
              <Label>Personal Instructions</Label>
              <Textarea
                rows={2}
                value={assignInstructions}
                onChange={(e) => setAssignInstructions(e.target.value)}
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setAssignTarget(null)}>
                Cancel
              </Button>
              <Button
                onClick={() => {
                  const mem = scopedMembers.find((m) => m.id === assignMemberId);
                  const tr = scopedTrainers.find((t) => t.id === assignTrainerId);
                  if (!mem || !assignTarget) return;
                  assignWorkoutToMember({
                    gymId: activeGymId,
                    memberId: mem.id,
                    memberName: mem.fullName,
                    workoutPlanId: assignTarget.id,
                    workoutPlanName: assignTarget.name,
                    trainerId: tr?.id ?? "tr-1",
                    trainerName: tr?.name ?? "Vikramjeet Singh",
                    startDate: "2026-12-11",
                    endDate: "2027-02-05",
                    frequencyPerWeek: assignTarget.daysPerWeek,
                    completionPct: 0,
                    status: "Active",
                    personalInstructions: assignInstructions,
                  });
                  toast.success(`Assigned "${assignTarget.name}" to ${mem.fullName}`);
                  setAssignTarget(null);
                }}
              >
                Confirm Assignment
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <Dialog open={Boolean(deleteTarget)} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Workout Plan</DialogTitle>
            <DialogDescription>
              Delete <strong>{deleteTarget?.name}</strong>? Existing member assignment records are kept in history.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                if (deleteTarget) {
                  deleteWorkoutPlan(deleteTarget.id);
                  toast.success(`Deleted "${deleteTarget.name}"`);
                  setDeleteTarget(null);
                }
              }}
            >
              Delete Plan
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {animModalIndex !== null && plannerPlan && (
        <ExerciseDetailModal
          exercises={plannerPlan.exercises.map((ex) => {
            const matchedLib = exercises.find((e) => e.name.toLowerCase() === ex.exerciseName.toLowerCase());
            return {
              exerciseName: ex.exerciseName,
              category: matchedLib?.category ?? matchedLib?.muscleGroup ?? "Strength",
              muscleGroup: matchedLib?.targetMuscle ?? matchedLib?.muscleGroup ?? "Full Body",
              focusAreas: matchedLib
                ? (matchedLib.targetMuscle ?? matchedLib.muscleGroup).split(",").map((s) => s.trim()).filter(Boolean)
                : [],
              equipment: matchedLib?.equipment ?? "Gym Equipment",
              difficulty: matchedLib?.difficulty ?? "Intermediate",
              instructions: matchedLib?.coachingCue ?? null,
              sets: ex.sets,
              repetitions: ex.reps,
              restSeconds: ex.restSec,
              durationMinutes: ex.durationMin ?? null,
              animationKey: resolveAnimationKeyFromName(ex.exerciseName),
            };
          })}
          initialIndex={animModalIndex}
          onClose={() => setAnimModalIndex(null)}
        />
      )}
    </div>
  );
}
