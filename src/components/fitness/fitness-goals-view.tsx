"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Plus, Target, Trophy } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SelectField } from "@/components/ui/select";
import { StatusBadge } from "@/components/shared/status-badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { FitnessGoalItem } from "@/types/gym";
import { formatDate } from "@/lib/format";
import { toast } from "sonner";

export function FitnessGoalsView() {
  const { activeGymId, filterByScope } = useTenantContext();
  const fitnessGoals = useGymStore((s) => s.fitnessGoals);
  const members = useGymStore((s) => s.members);
  const addFitnessGoal = useGymStore((s) => s.addFitnessGoal);
  const updateFitnessGoal = useGymStore((s) => s.updateFitnessGoal);
  const toggleGoalMilestone = useGymStore((s) => s.toggleGoalMilestone);

  const scopedMembers = useMemo(() => filterByScope(members), [filterByScope, members]);
  const gymGoals = useMemo(
    () => fitnessGoals.filter((g) => g.gymId === activeGymId || activeGymId === "gym-2"),
    [fitnessGoals, activeGymId]
  );

  const [open, setOpen] = useState(false);
  const [memberId, setMemberId] = useState(scopedMembers[0]?.id ?? "");
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<FitnessGoalItem["category"]>("Weight Loss");
  const [targetValue, setTargetValue] = useState("5 kg");
  const [targetDate, setTargetDate] = useState("2027-02-15");
  const [milestoneTitle, setMilestoneTitle] = useState("First 2 kg checkpoint");

  const [milestoneGoal, setMilestoneGoal] = useState<FitnessGoalItem | null>(null);
  const [newMilestoneText, setNewMilestoneText] = useState("");

  const handleCreateGoal = (e: React.FormEvent) => {
    e.preventDefault();
    const mem = scopedMembers.find((m) => m.id === memberId) ?? scopedMembers[0];
    if (!mem || !title.trim()) return;
    addFitnessGoal({
      gymId: activeGymId,
      memberId: mem.id,
      memberName: mem.fullName,
      title: title.trim(),
      category,
      targetValue,
      currentValue: "0",
      progressPct: 0,
      targetDate,
      status: "Active",
      milestones: [
        {
          id: `ms-${Date.now()}`,
          title: milestoneTitle.trim() || "Initial checkpoint",
          achieved: false,
        },
      ],
    });
    toast.success(`Created goal "${title}" for ${mem.fullName}`);
    setTitle("");
    setOpen(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[#202C2B]">Fitness Goals &amp; Milestone Tracking</h2>
          <p className="text-xs text-[#84918D]">
            Track member targets (e.g., Lose 5 kg, Gain 3 kg muscle, Complete 20 sessions) with checkable milestones.
          </p>
        </div>
        <Button onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" />
          Create Fitness Goal
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {gymGoals.map((goal) => (
          <Card key={goal.id} className="flex flex-col justify-between">
            <CardHeader className="pb-2">
              <div className="flex items-start justify-between gap-2">
                <Badge variant="default">{goal.category}</Badge>
                <StatusBadge status={goal.status} />
              </div>
              <CardTitle className="mt-2 flex items-center gap-2 text-base">
                <Target className="h-4 w-4 text-[#075B55]" />
                {goal.title}
              </CardTitle>
              <CardDescription>
                <Link href={`/members/${goal.memberId}`} className="font-medium text-[#202C2B] hover:text-[#075B55]">
                  {goal.memberName}
                </Link>{" "}
                · Target by {formatDate(goal.targetDate)}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-[#84918D]">
                    {goal.currentValue} / {goal.targetValue}
                  </span>
                  <span className="font-bold text-[#075B55] tabular-nums">{goal.progressPct}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[#EEF2EA]">
                  <div
                    className="h-full rounded-full bg-[#075B55] transition-all"
                    style={{ width: `${goal.progressPct}%` }}
                  />
                </div>
              </div>

              <div className="space-y-1.5 rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-3">
                <p className="text-[11px] font-semibold text-[#202C2B]">Milestones</p>
                {goal.milestones.map((ms) => (
                  <label
                    key={ms.id}
                    className="flex items-center justify-between gap-2 text-xs cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={ms.achieved}
                        onChange={() => {
                          toggleGoalMilestone(goal.id, ms.id);
                          toast.success(`Updated milestone "${ms.title}"`);
                        }}
                        className="h-3.5 w-3.5 accent-[#075B55]"
                      />
                      <span className={ms.achieved ? "line-through text-[#84918D]" : "text-[#202C2B]"}>
                        {ms.title}
                      </span>
                    </span>
                    {ms.achieved && ms.date ? (
                      <span className="text-[10px] text-[#27845C]">{formatDate(ms.date)}</span>
                    ) : null}
                  </label>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  className="flex-1"
                  onClick={() => {
                    setMilestoneGoal(goal);
                    setNewMilestoneText("");
                  }}
                >
                  <Trophy className="h-3.5 w-3.5 text-[#075B55]" />
                  Add Milestone
                </Button>
                {goal.status !== "Completed" && (
                  <Button
                    size="sm"
                    onClick={() => {
                      updateFitnessGoal(goal.id, { status: "Completed", progressPct: 100 });
                      toast.success(`Marked "${goal.title}" completed!`);
                    }}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Complete
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Create Goal Modal */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Create Member Fitness Goal</DialogTitle>
            <DialogDescription>Set measurable milestone targets and deadline.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateGoal} className="space-y-3">
            <div className="space-y-1">
              <Label>Assign to Member</Label>
              <SelectField
                value={memberId}
                onChange={(e) => setMemberId(e.target.value)}
                options={scopedMembers.map((m) => ({ label: m.fullName, value: m.id }))}
              />
            </div>
            <div className="space-y-1">
              <Label>Goal Title</Label>
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Lose 5 kg before March"
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Category</Label>
                <SelectField
                  value={category}
                  onChange={(e) => setCategory(e.target.value as FitnessGoalItem["category"])}
                  options={["Weight Loss", "Muscle Gain", "Sessions", "Strength", "Endurance"].map((c) => ({
                    label: c,
                    value: c,
                  }))}
                />
              </div>
              <div className="space-y-1">
                <Label>Target Value</Label>
                <Input value={targetValue} onChange={(e) => setTargetValue(e.target.value)} required />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Target Date</Label>
                <Input type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} required />
              </div>
              <div className="space-y-1">
                <Label>First Milestone</Label>
                <Input value={milestoneTitle} onChange={(e) => setMilestoneTitle(e.target.value)} />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">Save Goal</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Add Milestone Modal */}
      <Dialog open={Boolean(milestoneGoal)} onOpenChange={(o) => !o && setMilestoneGoal(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Add Milestone</DialogTitle>
            <DialogDescription>{milestoneGoal?.title}</DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!milestoneGoal || !newMilestoneText.trim()) return;
              updateFitnessGoal(milestoneGoal.id, {
                milestones: [
                  ...milestoneGoal.milestones,
                  { id: `ms-${Date.now()}`, title: newMilestoneText.trim(), achieved: false },
                ],
              });
              toast.success("Added milestone");
              setMilestoneGoal(null);
            }}
            className="space-y-3"
          >
            <Input
              value={newMilestoneText}
              onChange={(e) => setNewMilestoneText(e.target.value)}
              placeholder="e.g., Complete 12 cardio intervals"
              required
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setMilestoneGoal(null)}>
                Cancel
              </Button>
              <Button type="submit">Add</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
