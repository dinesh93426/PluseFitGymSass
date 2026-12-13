"use client";

import React, { useMemo, useState } from "react";
import {
  Activity,
  Dumbbell,
  Edit3,
  Eye,
  Heart,
  Plus,
  Search,
  ShieldCheck,
  Tag,
  Trash2,
} from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SelectField } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useGymStore } from "@/store/useGymStore";
import { Exercise } from "@/types/gym";
import { toast } from "sonner";

export default function ExerciseLibraryPage() {
  const exercises = useGymStore((s) => s.exercises);
  const customCategories = useGymStore((s) => s.customExerciseCategories);
  const addExercise = useGymStore((s) => s.addExercise);
  const updateExercise = useGymStore((s) => s.updateExercise);
  const deleteExercise = useGymStore((s) => s.deleteExercise);
  const toggleExerciseFavorite = useGymStore((s) => s.toggleExerciseFavorite);
  const addExerciseCategory = useGymStore((s) => s.addExerciseCategory);

  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [diffFilter, setDiffFilter] = useState("all");
  const [onlyFavs, setOnlyFavs] = useState(false);

  // Add / Edit Dialog
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingEx, setEditingEx] = useState<Exercise | null>(null);
  const [name, setName] = useState("");
  const [category, setCategory] = useState("Chest");
  const [targetMuscle, setTargetMuscle] = useState("");
  const [equipment, setEquipment] = useState<Exercise["equipment"]>("Dumbbell");
  const [difficulty, setDifficulty] = useState<Exercise["difficulty"]>("Beginner");
  const [defaultSetsReps, setDefaultSetsReps] = useState("3 × 10-12");
  const [durationLabel, setDurationLabel] = useState("10 min");
  const [coachingCue, setCoachingCue] = useState("");
  const [safetyNotes, setSafetyNotes] = useState("");

  // Custom Category Dialog
  const [catOpen, setCatOpen] = useState(false);
  const [newCat, setNewCat] = useState("");

  // Details & Delete Dialogs
  const [detailEx, setDetailEx] = useState<Exercise | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Exercise | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return exercises.filter((e) => {
      const exCat = e.category ?? e.muscleGroup;
      if (categoryFilter !== "all" && exCat !== categoryFilter) return false;
      if (diffFilter !== "all" && e.difficulty !== diffFilter) return false;
      if (onlyFavs && !e.isFavorite) return false;
      if (
        q &&
        !e.name.toLowerCase().includes(q) &&
        !e.equipment.toLowerCase().includes(q) &&
        !(e.targetMuscle ?? "").toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [exercises, query, categoryFilter, diffFilter, onlyFavs]);

  const openAdd = () => {
    setEditingEx(null);
    setName("");
    setCategory(customCategories[0] ?? "Chest");
    setTargetMuscle("Pectorals, Triceps");
    setEquipment("Dumbbell");
    setDifficulty("Beginner");
    setDefaultSetsReps("3 × 10-12");
    setDurationLabel("10 min");
    setCoachingCue("");
    setSafetyNotes("Keep spine neutral and control tempo.");
    setEditorOpen(true);
  };

  const openEdit = (ex: Exercise) => {
    setEditingEx(ex);
    setName(ex.name);
    setCategory(ex.category ?? ex.muscleGroup);
    setTargetMuscle(ex.targetMuscle ?? ex.muscleGroup);
    setEquipment(ex.equipment);
    setDifficulty(ex.difficulty);
    setDefaultSetsReps(ex.defaultSetsReps);
    setDurationLabel(ex.durationLabel ?? "10 min");
    setCoachingCue(ex.coachingCue);
    setSafetyNotes(ex.safetyNotes ?? "");
    setEditorOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const payload: Omit<Exercise, "id"> = {
      name,
      muscleGroup: category as Exercise["muscleGroup"],
      category,
      targetMuscle,
      equipment,
      difficulty,
      defaultSetsReps,
      durationLabel,
      coachingCue,
      safetyNotes,
      isFavorite: editingEx?.isFavorite ?? false,
    };
    if (editingEx) {
      updateExercise(editingEx.id, payload);
      toast.success(`Updated exercise "${name}"`);
    } else {
      addExercise(payload);
      toast.success(`Added "${name}" to exercise library`);
    }
    setEditorOpen(false);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Exercise Library (${exercises.length})`}
        description="Searchable movement database with muscle targets, safety notes, custom categories, and favorites."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setCatOpen(true)}>
              <Tag className="h-4 w-4" />
              New Category
            </Button>
            <Button onClick={openAdd}>
              <Plus className="h-4 w-4" />
              Add Exercise
            </Button>
          </div>
        }
      />

      {/* Filter Bar */}
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex flex-1 flex-wrap items-center gap-2.5 min-w-[260px]">
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#A3ADA8]" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search movement, muscle, gear..."
                className="pl-9"
              />
            </div>
            <div className="w-48">
              <SelectField
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                options={[
                  { label: `All Categories (${customCategories.length})`, value: "all" },
                  ...customCategories.map((c) => ({ label: c, value: c })),
                ]}
              />
            </div>
            <div className="w-40">
              <SelectField
                value={diffFilter}
                onChange={(e) => setDiffFilter(e.target.value)}
                options={[
                  { label: "All Levels", value: "all" },
                  { label: "Beginner", value: "Beginner" },
                  { label: "Intermediate", value: "Intermediate" },
                  { label: "Advanced", value: "Advanced" },
                ]}
              />
            </div>
            <Button
              type="button"
              variant={onlyFavs ? "default" : "outline"}
              size="sm"
              onClick={() => setOnlyFavs((v) => !v)}
            >
              <Heart className={`h-3.5 w-3.5 ${onlyFavs ? "fill-white" : "text-[#075B55]"}`} />
              Favourites
            </Button>
          </div>
          <span className="text-xs text-[#84918D]">{filtered.length} shown</span>
        </CardContent>
      </Card>

      {/* Grid */}
      {filtered.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-[#84918D]">
            No exercises match your filters.
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          {filtered.map((ex) => (
            <Card key={ex.id} className="flex flex-col justify-between">
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Badge variant="default">{ex.category ?? ex.muscleGroup}</Badge>
                    <Badge variant="neutral">{ex.difficulty}</Badge>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      toggleExerciseFavorite(ex.id);
                      toast.success(
                        ex.isFavorite ? `Removed ${ex.name} from favourites` : `Marked ${ex.name} as favourite`
                      );
                    }}
                    className="rounded-md p-1 hover:bg-[#EEF2EA] cursor-pointer"
                    aria-label="Toggle favourite"
                  >
                    <Heart
                      className={`h-4 w-4 ${
                        ex.isFavorite ? "fill-[#075B55] text-[#075B55]" : "text-[#A3ADA8]"
                      }`}
                    />
                  </button>
                </div>

                {/* Illustration Placeholder */}
                <div className="mt-2.5 flex h-20 items-center justify-center rounded-lg border border-[#E4EAE5] bg-[#EEF2EA]">
                  <div className="flex flex-col items-center gap-1 text-[#84918D]">
                    <Dumbbell className="h-5 w-5 text-[#075B55]" />
                    <span className="text-[10px] font-medium">{ex.targetMuscle ?? ex.muscleGroup}</span>
                  </div>
                </div>

                <CardTitle className="mt-2.5 text-sm font-semibold">{ex.name}</CardTitle>
                <CardDescription className="font-mono text-[11px]">
                  {ex.equipment} · {ex.defaultSetsReps} · {ex.durationLabel ?? "10 min"}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="line-clamp-2 text-xs leading-relaxed text-[#84918D]">
                  <Activity className="mr-1 inline h-3.5 w-3.5 text-[#075B55]" />
                  {ex.coachingCue}
                </p>
                <div className="flex items-center justify-end gap-1 border-t border-[#EEF2EA] pt-2">
                  <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => setDetailEx(ex)}>
                    <Eye className="h-3.5 w-3.5" />
                    View
                  </Button>
                  <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => openEdit(ex)}>
                    <Edit3 className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-[#D96C6C] hover:text-[#D96C6C]"
                    onClick={() => setDeleteTarget(ex)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Add / Edit Exercise Modal */}
      <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingEx ? "Edit Exercise" : "Add Exercise Movement"}</DialogTitle>
            <DialogDescription>Standardized exercise entry for workout templates.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1 sm:col-span-2">
                <Label>Exercise Name *</Label>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Bulgarian Split Squat"
                  required
                />
              </div>
              <div className="space-y-1">
                <Label>Category</Label>
                <SelectField
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  options={customCategories.map((c) => ({ label: c, value: c }))}
                />
              </div>
              <div className="space-y-1">
                <Label>Target Muscle Group</Label>
                <Input
                  value={targetMuscle}
                  onChange={(e) => setTargetMuscle(e.target.value)}
                  placeholder="e.g., Quads, Glutes"
                  required
                />
              </div>
              <div className="space-y-1">
                <Label>Equipment</Label>
                <SelectField
                  value={equipment}
                  onChange={(e) => setEquipment(e.target.value as Exercise["equipment"])}
                  options={[
                    "Barbell",
                    "Dumbbell",
                    "Cable",
                    "Machine",
                    "Bodyweight",
                    "Kettlebell",
                    "Cardio Machine",
                  ].map((eq) => ({ label: eq, value: eq }))}
                />
              </div>
              <div className="space-y-1">
                <Label>Difficulty Level</Label>
                <SelectField
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value as Exercise["difficulty"])}
                  options={["Beginner", "Intermediate", "Advanced"].map((d) => ({ label: d, value: d }))}
                />
              </div>
              <div className="space-y-1">
                <Label>Suggested Sets × Reps</Label>
                <Input value={defaultSetsReps} onChange={(e) => setDefaultSetsReps(e.target.value)} required />
              </div>
              <div className="space-y-1">
                <Label>Exercise Duration</Label>
                <Input value={durationLabel} onChange={(e) => setDurationLabel(e.target.value)} required />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Instructions / Coaching Cue *</Label>
              <Textarea rows={2} value={coachingCue} onChange={(e) => setCoachingCue(e.target.value)} required />
            </div>
            <div className="space-y-1">
              <Label>Safety Notes</Label>
              <Input value={safetyNotes} onChange={(e) => setSafetyNotes(e.target.value)} />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setEditorOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">{editingEx ? "Save Changes" : "Add Exercise"}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* View Details Modal */}
      <Dialog open={Boolean(detailEx)} onOpenChange={(o) => !o && setDetailEx(null)}>
        <DialogContent className="max-w-md">
          {detailEx && (
            <>
              <DialogHeader>
                <DialogTitle>{detailEx.name}</DialogTitle>
                <DialogDescription>
                  {detailEx.category ?? detailEx.muscleGroup} · {detailEx.equipment} · {detailEx.difficulty}
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3 text-xs">
                <div className="flex h-28 items-center justify-center rounded-xl border border-[#E4EAE5] bg-[#EEF2EA]">
                  <div className="text-center">
                    <Dumbbell className="mx-auto h-7 w-7 text-[#075B55]" />
                    <p className="mt-1 font-medium text-[#202C2B]">
                      Target: {detailEx.targetMuscle ?? detailEx.muscleGroup}
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 rounded-lg border border-[#E4EAE5] p-2.5 font-mono">
                  <span>Sets/Reps: {detailEx.defaultSetsReps}</span>
                  <span>Duration: {detailEx.durationLabel ?? "10 min"}</span>
                </div>
                <div>
                  <p className="font-semibold text-[#202C2B]">Execution Instructions</p>
                  <p className="mt-1 text-[#84918D]">{detailEx.coachingCue}</p>
                </div>
                <div className="rounded-lg border border-[#A8D5C8] bg-[#E8F3EF] p-3 text-[#075B55]">
                  <p className="flex items-center gap-1.5 font-semibold">
                    <ShieldCheck className="h-4 w-4" />
                    Safety Notes
                  </p>
                  <p className="mt-1">{detailEx.safetyNotes ?? "Control eccentric phase and warm up joints."}</p>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Custom Category Modal */}
      <Dialog open={catOpen} onOpenChange={setCatOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Create Exercise Category</DialogTitle>
            <DialogDescription>Add a custom category tag to your gym library.</DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newCat.trim()) return;
              addExerciseCategory(newCat);
              toast.success(`Added category "${newCat.trim()}"`);
              setNewCat("");
              setCatOpen(false);
            }}
            className="space-y-3"
          >
            <Input
              value={newCat}
              onChange={(e) => setNewCat(e.target.value)}
              placeholder="e.g., Kettlebell Conditioning"
              required
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setCatOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">Add Category</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <Dialog open={Boolean(deleteTarget)} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Exercise</DialogTitle>
            <DialogDescription>
              Remove <strong>{deleteTarget?.name}</strong> from your exercise library?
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
                  deleteExercise(deleteTarget.id);
                  toast.success(`Deleted "${deleteTarget.name}"`);
                  setDeleteTarget(null);
                }
              }}
            >
              Delete
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
