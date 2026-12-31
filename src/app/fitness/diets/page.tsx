"use client";

import React, { useMemo, useState } from "react";
import { AlertTriangle, Copy, Edit3, Eye, Plus, Trash2, UserCheck } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SelectField } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { DietMealItem, DietPlan } from "@/types/gym";
import { toast } from "sonner";

const DEFAULT_MEALS: DietMealItem[] = [
  {
    slot: "Breakfast",
    time: "08:00 AM",
    foodName: "Idli & Paneer Bhurji",
    quantity: "3 Idli + 100g Paneer",
    items: "3 Idli + Sambar + 100g Paneer Bhurji",
    calories: 420,
    proteinGrams: 26,
    carbsGrams: 54,
    fatsGrams: 11,
    notes: "Light oil",
  },
  {
    slot: "Mid-morning snack",
    time: "11:00 AM",
    foodName: "Boiled Eggs / Sprouts",
    quantity: "3 Egg Whites + 1 Fruit",
    items: "3 Boiled Egg Whites + 1 Apple",
    calories: 160,
    proteinGrams: 12,
    carbsGrams: 22,
    fatsGrams: 2,
    notes: "Hydrate well",
  },
  {
    slot: "Lunch",
    time: "01:30 PM",
    foodName: "Rice, Dal & Chicken/Paneer",
    quantity: "150g Rice + 1 Bowl Dal + 150g Chicken/Paneer",
    items: "150g Steamed Rice + 1 Bowl Dal + 150g Grilled Chicken/Paneer + Vegetables",
    calories: 640,
    proteinGrams: 42,
    carbsGrams: 76,
    fatsGrams: 16,
    notes: "Add green salad",
  },
  {
    slot: "Evening snack",
    time: "05:30 PM",
    foodName: "Dosa / Whey Shake",
    quantity: "1 Plain Dosa + Whey",
    items: "1 Crisp Dosa or 1 Scoop Whey + Roasted Chana",
    calories: 240,
    proteinGrams: 26,
    carbsGrams: 24,
    fatsGrams: 4,
    notes: "Pre-workout",
  },
  {
    slot: "Dinner",
    time: "08:30 PM",
    foodName: "Chapati, Dal & Sabzi",
    quantity: "2 Chapati + 1 Bowl Dal + 150g Sabzi",
    items: "2 Whole Wheat Chapati + Dal + Mixed Vegetables + 100g Paneer/Egg Curry",
    calories: 490,
    proteinGrams: 28,
    carbsGrams: 58,
    fatsGrams: 15,
    notes: "Finish 2h before sleep",
  },
];

export default function DietPlansPage() {
  const { activeGymId, filterByScope } = useTenantContext();
  const dietPlans = useGymStore((s) => s.dietPlans);
  const members = useGymStore((s) => s.members);
  const addDietPlan = useGymStore((s) => s.addDietPlan);
  const updateDietPlan = useGymStore((s) => s.updateDietPlan);
  const deleteDietPlan = useGymStore((s) => s.deleteDietPlan);
  const duplicateDietPlan = useGymStore((s) => s.duplicateDietPlan);
  const assignFitnessPlanToMember = useGymStore((s) => s.assignFitnessPlanToMember);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<DietPlan | null>(null);
  const [previewPlan, setPreviewPlan] = useState<DietPlan | null>(null);
  const [assignTarget, setAssignTarget] = useState<DietPlan | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DietPlan | null>(null);
  const [selectedMemberId, setSelectedMemberId] = useState("");

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [preference, setPreference] = useState<DietPlan["preference"]>("Vegetarian");
  const [goal, setGoal] = useState<DietPlan["goal"]>("Weight Loss");
  const [meals, setMeals] = useState<DietMealItem[]>(DEFAULT_MEALS);

  const scopedMembers = useMemo(() => filterByScope(members), [filterByScope, members]);
  const gymDiets = useMemo(
    () => dietPlans.filter((d) => d.gymId === activeGymId || activeGymId === "gym-2"),
    [dietPlans, activeGymId]
  );

  // Automatic daily nutrition totals calculated from meal entries
  const computedTotals = useMemo(() => {
    return meals.reduce(
      (acc, m) => ({
        calories: acc.calories + (Number(m.calories) || 0),
        protein: acc.protein + (Number(m.proteinGrams) || 0),
        carbs: acc.carbs + (Number(m.carbsGrams) || 0),
        fats: acc.fats + (Number(m.fatsGrams) || 0),
      }),
      { calories: 0, protein: 0, carbs: 0, fats: 0 }
    );
  }, [meals]);

  const openCreate = () => {
    setEditingPlan(null);
    setName("");
    setDescription("");
    setPreference("Vegetarian");
    setGoal("Weight Loss");
    setMeals(DEFAULT_MEALS);
    setEditorOpen(true);
  };

  const openEdit = (dp: DietPlan) => {
    setEditingPlan(dp);
    setName(dp.name);
    setDescription(dp.description ?? "");
    setPreference(dp.preference);
    setGoal(dp.goal);
    setMeals(
      dp.meals.map((m) => ({
        ...m,
        foodName: m.foodName ?? m.slot,
        quantity: m.quantity ?? "1 serving",
        proteinGrams: m.proteinGrams ?? 25,
        carbsGrams: m.carbsGrams ?? 40,
        fatsGrams: m.fatsGrams ?? 10,
        notes: m.notes ?? "",
      }))
    );
    setEditorOpen(true);
  };

  const updateMealField = (idx: number, patch: Partial<DietMealItem>) => {
    setMeals((prev) => prev.map((m, i) => (i === idx ? { ...m, ...patch } : m)));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const payload = {
      gymId: activeGymId,
      name: name.trim(),
      description: description.trim() || "Estimated gym nutrition blueprint (non-medical).",
      preference,
      goal,
      calories: computedTotals.calories,
      proteinGrams: computedTotals.protein,
      carbsGrams: computedTotals.carbs,
      fatsGrams: computedTotals.fats,
      meals: meals.map((m) => ({
        ...m,
        items: m.foodName ? `${m.foodName}${m.quantity ? ` (${m.quantity})` : ""}` : m.items,
      })),
    };
    try {
      if (editingPlan) {
        await updateDietPlan(editingPlan.id, payload);
        toast.success(`Saved changes to "${name}" in database`);
      } else {
        await addDietPlan(payload);
        toast.success(`Saved diet plan "${name}" to database`);
      }
      setEditorOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save diet plan");
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Nutrition & Diet Plans"
        description="Indian meal blueprints with auto-calculated macro estimates across 5 daily meal slots."
        actions={
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Create Diet Plan
          </Button>
        }
      />

      <div className="flex items-center gap-2 rounded-lg border border-[#A8D5C8] bg-[#E8F3EF] px-4 py-2.5 text-xs text-[#075B55]">
        <AlertTriangle className="h-4 w-4 shrink-0 text-[#EA580C]" />
        <span>
          <strong>Nutrition Estimates Only:</strong> Calorie and macronutrient figures are demo estimates for fitness coaching. This is not a medical nutrition prescription.
        </span>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {gymDiets.map((dp) => (
          <Card key={dp.id} className="flex flex-col justify-between">
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="default">{dp.preference}</Badge>
                  <Badge variant="neutral">{dp.goal}</Badge>
                </div>
                <span className="text-xs text-[#84918D]">{dp.assignedMemberCount} members</span>
              </div>
              <CardTitle className="mt-2 text-base">{dp.name}</CardTitle>
              <CardDescription className="font-mono">
                Est. {dp.calories} kcal · P {dp.proteinGrams}g · C {dp.carbsGrams}g · F {dp.fatsGrams}g
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {dp.description ? <p className="text-xs text-[#84918D]">{dp.description}</p> : null}
              <div className="space-y-2">
                {dp.meals.map((meal, i) => (
                  <div key={i} className="rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-2.5 text-xs">
                    <div className="flex items-center justify-between font-semibold text-[#202C2B]">
                      <span>
                        {meal.slot} · {meal.time}
                      </span>
                      <span className="font-mono text-[#075B55]">~{meal.calories} kcal</span>
                    </div>
                    <p className="mt-1 text-[#84918D]">{meal.items}</p>
                    {meal.proteinGrams ? (
                      <p className="mt-0.5 font-mono text-[10px] text-[#84918D]">
                        P {meal.proteinGrams}g · C {meal.carbsGrams ?? 0}g · F {meal.fatsGrams ?? 0}g
                        {meal.notes ? ` · ${meal.notes}` : ""}
                      </p>
                    ) : null}
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  variant="outline"
                  className="flex-1"
                  onClick={() => {
                    setSelectedMemberId(scopedMembers[0]?.id ?? "");
                    setAssignTarget(dp);
                  }}
                >
                  <UserCheck className="h-3.5 w-3.5" />
                  Assign to Member
                </Button>
                <Button variant="outline" size="sm" onClick={() => setPreviewPlan(dp)} title="Preview">
                  <Eye className="h-3.5 w-3.5" />
                </Button>
                <Button variant="outline" size="sm" onClick={() => openEdit(dp)} title="Edit">
                  <Edit3 className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  title="Duplicate"
                  onClick={() => {
                    duplicateDietPlan(dp.id);
                    toast.success(`Duplicated "${dp.name}"`);
                  }}
                >
                  <Copy className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="text-[#D96C6C] hover:text-[#D96C6C]"
                  title="Delete"
                  onClick={() => setDeleteTarget(dp)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Create / Edit Diet Plan Modal */}
      <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
        <DialogContent className="max-w-3xl max-h-[88vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingPlan ? "Edit Diet Plan" : "Create Indian Diet Plan"}</DialogTitle>
            <DialogDescription>
              Daily calorie, protein, carb, and fat estimates automatically total from your 5 meal slots.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1 sm:col-span-2">
                <Label>Plan Name *</Label>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., South Indian High-Protein Cut"
                  required
                />
              </div>
              <div className="space-y-1">
                <Label>Preference</Label>
                <SelectField
                  value={preference}
                  onChange={(e) => setPreference(e.target.value as DietPlan["preference"])}
                  options={["Vegetarian", "Non-Vegetarian", "Eggetarian", "Vegan"].map((p) => ({
                    label: p,
                    value: p,
                  }))}
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label>Description</Label>
                <Input
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Focus foods & coaching notes..."
                />
              </div>
              <div className="space-y-1">
                <Label>Fitness Goal</Label>
                <SelectField
                  value={goal}
                  onChange={(e) => setGoal(e.target.value as DietPlan["goal"])}
                  options={["Weight Loss", "Fat Loss", "Muscle Gain", "Maintenance", "Body Recomposition"].map(
                    (g) => ({ label: g, value: g })
                  )}
                />
              </div>
            </div>

            {/* Auto-calculated nutrition summary */}
            <div className="grid grid-cols-2 gap-2 rounded-xl border border-[#A8D5C8] bg-[#E8F3EF] p-3 text-center text-xs sm:grid-cols-4">
              <div>
                <p className="text-[10px] text-[#075B55]">Est. Daily Calories</p>
                <p className="font-bold text-[#202C2B] tabular-nums">{computedTotals.calories} kcal</p>
              </div>
              <div>
                <p className="text-[10px] text-[#075B55]">Protein</p>
                <p className="font-bold text-[#202C2B] tabular-nums">{computedTotals.protein}g</p>
              </div>
              <div>
                <p className="text-[10px] text-[#075B55]">Carbs</p>
                <p className="font-bold text-[#202C2B] tabular-nums">{computedTotals.carbs}g</p>
              </div>
              <div>
                <p className="text-[10px] text-[#075B55]">Fats</p>
                <p className="font-bold text-[#202C2B] tabular-nums">{computedTotals.fats}g</p>
              </div>
            </div>

            {/* 5 Meal Schedule Slots */}
            <div className="space-y-3">
              {meals.map((m, idx) => (
                <div key={idx} className="rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-3 space-y-2 text-xs">
                  <div className="flex items-center justify-between font-semibold text-[#202C2B]">
                    <span>{m.slot}</span>
                    <span className="font-mono text-[#84918D]">{m.time}</span>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-6">
                    <div className="sm:col-span-2">
                      <Input
                        value={m.foodName ?? m.items}
                        onChange={(e) => updateMealField(idx, { foodName: e.target.value })}
                        placeholder="Food (e.g. Idli, Dal, Paneer)"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <Input
                        value={m.quantity ?? ""}
                        onChange={(e) => updateMealField(idx, { quantity: e.target.value })}
                        placeholder="Quantity"
                      />
                    </div>
                    <Input
                      type="number"
                      value={m.calories}
                      onChange={(e) => updateMealField(idx, { calories: Number(e.target.value) || 0 })}
                      placeholder="kcal"
                    />
                    <Input
                      type="number"
                      value={m.proteinGrams ?? 0}
                      onChange={(e) => updateMealField(idx, { proteinGrams: Number(e.target.value) || 0 })}
                      placeholder="Protein (g)"
                    />
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <Input
                      type="number"
                      value={m.carbsGrams ?? 0}
                      onChange={(e) => updateMealField(idx, { carbsGrams: Number(e.target.value) || 0 })}
                      placeholder="Carbs (g)"
                    />
                    <Input
                      type="number"
                      value={m.fatsGrams ?? 0}
                      onChange={(e) => updateMealField(idx, { fatsGrams: Number(e.target.value) || 0 })}
                      placeholder="Fats (g)"
                    />
                    <Input
                      value={m.notes ?? ""}
                      onChange={(e) => updateMealField(idx, { notes: e.target.value })}
                      placeholder="Meal notes"
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setEditorOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">{editingPlan ? "Save Changes" : "Save Diet Plan"}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Preview Modal */}
      <Dialog open={Boolean(previewPlan)} onOpenChange={(o) => !o && setPreviewPlan(null)}>
        <DialogContent className="max-w-lg">
          {previewPlan && (
            <>
              <DialogHeader>
                <DialogTitle>{previewPlan.name}</DialogTitle>
                <DialogDescription>
                  Est. {previewPlan.calories} kcal · P {previewPlan.proteinGrams}g · C {previewPlan.carbsGrams}g · F{" "}
                  {previewPlan.fatsGrams}g (Non-medical estimates)
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-2 text-xs">
                {previewPlan.meals.map((m, i) => (
                  <div key={i} className="rounded-lg border border-[#E4EAE5] p-2.5">
                    <div className="flex justify-between font-semibold">
                      <span>
                        {m.slot} ({m.time})
                      </span>
                      <span className="text-[#075B55]">~{m.calories} kcal</span>
                    </div>
                    <p className="mt-1 text-[#84918D]">{m.items}</p>
                  </div>
                ))}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Assign Modal */}
      <Dialog open={Boolean(assignTarget)} onOpenChange={(o) => !o && setAssignTarget(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Assign Diet Plan</DialogTitle>
            <DialogDescription>{assignTarget?.name}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <SelectField
              value={selectedMemberId}
              onChange={(e) => setSelectedMemberId(e.target.value)}
              options={scopedMembers.map((m) => ({ label: `${m.fullName} (${m.memberCode})`, value: m.id }))}
            />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setAssignTarget(null)}>
                Cancel
              </Button>
              <Button
                onClick={async () => {
                  if (!assignTarget || !selectedMemberId) return;
                  try {
                    await assignFitnessPlanToMember(selectedMemberId, undefined, assignTarget.id);
                    toast.success(`Assigned "${assignTarget.name}" to member`);
                    setAssignTarget(null);
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : "Failed to assign diet plan");
                  }
                }}
              >
                Assign Plan
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <Dialog open={Boolean(deleteTarget)} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Diet Plan</DialogTitle>
            <DialogDescription>
              Delete <strong>{deleteTarget?.name}</strong> from your diet blueprints?
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={async () => {
                if (!deleteTarget) return;
                try {
                  await deleteDietPlan(deleteTarget.id);
                  toast.success(`Deleted "${deleteTarget.name}"`);
                  setDeleteTarget(null);
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : "Failed to delete diet plan");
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
