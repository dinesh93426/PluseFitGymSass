"use client";

import React, { useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  CalendarDays,
  Copy,
  Edit3,
  Eye,
  Plus,
  Search,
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
import { CATALOG_EXERCISE_META, PREDEFINED_WORKOUT_TEMPLATES } from "@/lib/workout-templates";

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
  const [exSearch, setExSearch] = useState("");
  const [exCategory, setExCategory] = useState("All");
  const [exMuscle, setExMuscle] = useState("All");
  const [exEquipment, setExEquipment] = useState("All");
  const [exDifficulty, setExDifficulty] = useState("All");
  const [selectedTemplateCode, setSelectedTemplateCode] = useState("");
  const [builderPreviewIdx, setBuilderPreviewIdx] = useState<number | null>(null);
  const [savingPlan, setSavingPlan] = useState(false);

  const combinedExerciseOptions = useMemo(() => {
    const byName = new Map<
      string,
      { name: string; category: string; muscleGroup: string; equipment: string; difficulty: string }
    >();
    for (const meta of CATALOG_EXERCISE_META) {
      byName.set(meta.name.toLowerCase(), meta);
    }
    for (const ex of exercises) {
      byName.set(ex.name.toLowerCase(), {
        name: ex.name,
        category: ex.category ?? ex.muscleGroup,
        muscleGroup: ex.targetMuscle ?? ex.muscleGroup,
        equipment: ex.equipment,
        difficulty: ex.difficulty,
      });
    }
    return Array.from(byName.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [exercises]);

  const filteredExerciseOptions = useMemo(() => {
    return combinedExerciseOptions.filter((ex) => {
      if (exSearch.trim() && !ex.name.toLowerCase().includes(exSearch.trim().toLowerCase())) return false;
      if (exCategory !== "All" && ex.category !== exCategory) return false;
      if (exMuscle !== "All" && !ex.muscleGroup.toLowerCase().includes(exMuscle.toLowerCase())) return false;
      if (exEquipment !== "All" && ex.equipment !== exEquipment) return false;
      if (exDifficulty !== "All" && ex.difficulty !== exDifficulty) return false;
      return true;
    });
  }, [combinedExerciseOptions, exSearch, exCategory, exMuscle, exEquipment, exDifficulty]);

  const matchingTemplates = useMemo(() => {
    return PREDEFINED_WORKOUT_TEMPLATES.filter((t) => t.goal === goal || goal === ("Fat Loss" as WorkoutPlan["goal"]));
  }, [goal]);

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

  const applyGoalLevelTemplate = (targetGoal: WorkoutPlan["goal"], targetLevel: WorkoutPlan["level"], silent = false) => {
    const tpl =
      PREDEFINED_WORKOUT_TEMPLATES.find((t) => t.goal === targetGoal && t.level === targetLevel) ??
      PREDEFINED_WORKOUT_TEMPLATES[0];
    if (!tpl) return;
    setName(tpl.name);
    setDescription(tpl.description);
    setGoal(tpl.goal);
    setLevel(tpl.level);
    setDaysPerWeek(tpl.daysPerWeek);
    setDurationWeeks(tpl.durationWeeks);
    setWorkoutDurationMin(tpl.workoutDurationMin);
    setTrainerInstructions(tpl.trainerInstructions);
    setItems(tpl.exercises.map((e) => ({ ...e, durationMin: e.durationMin ?? 8 })));
    setSelectedTemplateCode(tpl.code);
    if (!silent) {
      toast.success(`Loaded "${tpl.name}" template`);
    }
  };

  const openCreate = () => {
    setEditingPlan(null);
    applyGoalLevelTemplate("Muscle Gain", "Intermediate", true);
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

  const applyPredefinedTemplate = (code?: string) => {
    const tpl =
      PREDEFINED_WORKOUT_TEMPLATES.find((t) => t.code === (code || selectedTemplateCode)) ??
      PREDEFINED_WORKOUT_TEMPLATES.find((t) => t.goal === goal && t.level === level) ??
      PREDEFINED_WORKOUT_TEMPLATES[0];
    if (!tpl) return;
    setName(tpl.name);
    setDescription(tpl.description);
    setGoal(tpl.goal);
    setLevel(tpl.level);
    setDaysPerWeek(tpl.daysPerWeek);
    setDurationWeeks(tpl.durationWeeks);
    setWorkoutDurationMin(tpl.workoutDurationMin);
    setTrainerInstructions(tpl.trainerInstructions);
    setItems(tpl.exercises.map((e) => ({ ...e, durationMin: e.durationMin ?? 8 })));
    toast.success(`Loaded "${tpl.name}" template`);
  };

  const moveItem = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= items.length) return;
    setItems((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(target, 0, moved!);
      return copy;
    });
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

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || items.length === 0) {
      toast.error("Please enter a plan name and at least one exercise.");
      return;
    }
    setSavingPlan(true);
    try {
      if (editingPlan) {
        await updateWorkoutPlan(editingPlan.id, {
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
        toast.success(`Saved changes to "${name}" in database`);
      } else {
        await addWorkoutPlan({
          gymId: activeGymId,
          name: name.trim(),
          description: description.trim(),
          goal,
          level,
          daysPerWeek,
          durationWeeks,
          workoutDurationMin,
          trainerInstructions,
          createdBy: scopedTrainers[0]?.name ?? "Coach",
          exercises: items,
        });
        toast.success(`Saved workout plan "${name}" to database`);
      }
      setBuilderOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save workout plan to database");
    } finally {
      setSavingPlan(false);
    }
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
                  onChange={(e) => {
                    const nextGoal = e.target.value as WorkoutPlan["goal"];
                    setGoal(nextGoal);
                    if (!editingPlan) {
                      applyGoalLevelTemplate(nextGoal, level, false);
                    }
                  }}
                  options={FITNESS_GOALS.map((g) => ({ label: g, value: g }))}
                />
              </div>
              <div className="space-y-1">
                <Label>Experience Level</Label>
                <SelectField
                  value={level}
                  onChange={(e) => {
                    const nextLevel = e.target.value as WorkoutPlan["level"];
                    setLevel(nextLevel);
                    if (!editingPlan) {
                      applyGoalLevelTemplate(goal, nextLevel, false);
                    }
                  }}
                  options={["Beginner", "Intermediate", "Advanced"].map((l) => ({ label: l, value: l }))}
                />
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 sm:col-span-2">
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

            {/* Predefined Template Loader */}
            <div className="rounded-xl border border-[#CBE0D6] bg-[#EEF6F2] p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[#075B55]">
                  Predefined Templates ({goal} · {PREDEFINED_WORKOUT_TEMPLATES.length} total across 6 goals)
                </p>
                <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                  <div className="w-full sm:w-60">
                    <SelectField
                      value={selectedTemplateCode}
                      onChange={(e) => setSelectedTemplateCode(e.target.value)}
                      options={[
                        { label: `Match ${goal} (${level})`, value: "" },
                        ...matchingTemplates.map((t) => ({
                          label: `${t.level}: ${t.name}`,
                          value: t.code,
                        })),
                      ]}
                    />
                  </div>
                  <Button type="button" variant="outline" size="sm" onClick={() => applyPredefinedTemplate()}>
                    Load Template
                  </Button>
                </div>
              </div>
            </div>

            {/* Add Exercise Row + Search & Filters */}
            <div className="rounded-xl border border-[#E4EAE5] bg-[#EEF2EA] p-3 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[#202C2B]">
                  Search &amp; Add Exercises ({filteredExerciseOptions.length} matching)
                </p>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
                <div className="relative sm:col-span-2 lg:col-span-1">
                  <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#84918D]" />
                  <Input
                    value={exSearch}
                    onChange={(e) => setExSearch(e.target.value)}
                    placeholder="Search..."
                    className="pl-8 text-xs"
                  />
                </div>
                <SelectField
                  value={exCategory}
                  onChange={(e) => setExCategory(e.target.value)}
                  options={[
                    { label: "All Categories", value: "All" },
                    ...Array.from(new Set(combinedExerciseOptions.map((e) => e.category))).map((c) => ({
                      label: c,
                      value: c,
                    })),
                  ]}
                />
                <SelectField
                  value={exMuscle}
                  onChange={(e) => setExMuscle(e.target.value)}
                  options={[
                    { label: "All Muscles", value: "All" },
                    ...Array.from(new Set(combinedExerciseOptions.map((e) => e.muscleGroup))).map((m) => ({
                      label: m,
                      value: m,
                    })),
                  ]}
                />
                <SelectField
                  value={exEquipment}
                  onChange={(e) => setExEquipment(e.target.value)}
                  options={[
                    { label: "All Equipment", value: "All" },
                    ...Array.from(new Set(combinedExerciseOptions.map((e) => e.equipment))).map((eq) => ({
                      label: eq,
                      value: eq,
                    })),
                  ]}
                />
                <SelectField
                  value={exDifficulty}
                  onChange={(e) => setExDifficulty(e.target.value)}
                  options={[
                    { label: "All Levels", value: "All" },
                    { label: "Beginner", value: "Beginner" },
                    { label: "Intermediate", value: "Intermediate" },
                    { label: "Advanced", value: "Advanced" },
                  ]}
                />
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-8">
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
                    options={
                      filteredExerciseOptions.length > 0
                        ? filteredExerciseOptions.map((ex) => ({ label: ex.name, value: ex.name }))
                        : [{ label: "No matching exercise", value: "" }]
                    }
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

              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {items.map((it, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between gap-2 rounded-lg border border-[#E4EAE5] bg-white px-3 py-1.5 text-xs"
                  >
                    <span className="truncate">
                      <strong>{it.day}</strong> · {it.exerciseName} ({it.sets}×{it.reps}, {it.restSec}s rest,{" "}
                      {it.durationMin}m)
                    </span>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setBuilderPreviewIdx(idx)}
                        title="Preview 2D Animation"
                        className="rounded p-1 text-[#075B55] hover:bg-[#EEF6F2]"
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveItem(idx, -1)}
                        title="Move Up"
                        className="rounded p-1 text-[#51605A] hover:bg-[#EEF2EA] disabled:opacity-30"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === items.length - 1}
                        onClick={() => moveItem(idx, 1)}
                        title="Move Down"
                        className="rounded p-1 text-[#51605A] hover:bg-[#EEF2EA] disabled:opacity-30"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-[#D96C6C] hover:underline cursor-pointer pl-1"
                      >
                        Remove
                      </button>
                    </div>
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

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setBuilderOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={savingPlan}>
                {savingPlan ? "Saving..." : editingPlan ? "Save Changes" : "Save Workout Plan"}
              </Button>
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
                disabled={savingPlan}
                onClick={async () => {
                  const mem = scopedMembers.find((m) => m.id === assignMemberId);
                  const tr = scopedTrainers.find((t) => t.id === assignTrainerId);
                  if (!mem || !assignTarget) return;
                  setSavingPlan(true);
                  try {
                    const today = new Date().toISOString().slice(0, 10);
                    const end = new Date(Date.now() + assignTarget.durationWeeks * 7 * 86400000)
                      .toISOString()
                      .slice(0, 10);
                    await assignWorkoutToMember({
                      gymId: activeGymId,
                      memberId: mem.id,
                      memberName: mem.fullName,
                      workoutPlanId: assignTarget.id,
                      workoutPlanName: assignTarget.name,
                      trainerId: tr?.id ?? "",
                      trainerName: tr?.name ?? "Coach",
                      startDate: today,
                      endDate: end,
                      frequencyPerWeek: assignTarget.daysPerWeek,
                      completionPct: 0,
                      status: "Active",
                      personalInstructions: assignInstructions,
                    });
                    toast.success(`Assigned "${assignTarget.name}" to ${mem.fullName}`);
                    setAssignTarget(null);
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : "Failed to assign workout plan");
                  } finally {
                    setSavingPlan(false);
                  }
                }}
              >
                {savingPlan ? "Assigning..." : "Confirm Assignment"}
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
              disabled={savingPlan}
              onClick={async () => {
                if (!deleteTarget) return;
                setSavingPlan(true);
                try {
                  await deleteWorkoutPlan(deleteTarget.id);
                  toast.success(`Deleted "${deleteTarget.name}"`);
                  setDeleteTarget(null);
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : "Failed to delete workout plan");
                } finally {
                  setSavingPlan(false);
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
      {builderPreviewIdx !== null && items.length > 0 && (
        <ExerciseDetailModal
          exercises={items.map((ex) => {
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
          initialIndex={builderPreviewIdx}
          onClose={() => setBuilderPreviewIdx(null)}
        />
      )}
    </div>
  );
}
