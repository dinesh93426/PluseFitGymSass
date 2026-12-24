"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Plus, Search, SlidersHorizontal } from "lucide-react";
import { DataTable, ColumnDef } from "@/components/shared/data-table";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { SelectField } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { WorkoutAssignment } from "@/types/gym";
import { formatDate } from "@/lib/format";
import { toast } from "sonner";

export function WorkoutAssignmentsView() {
  const { activeGymId, filterByScope } = useTenantContext();
  const workoutAssignments = useGymStore((s) => s.workoutAssignments);
  const workoutPlans = useGymStore((s) => s.workoutPlans);
  const members = useGymStore((s) => s.members);
  const trainers = useGymStore((s) => s.trainers);
  const assignWorkoutToMember = useGymStore((s) => s.assignWorkoutToMember);
  const updateWorkoutAssignment = useGymStore((s) => s.updateWorkoutAssignment);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");

  // Assign New Modal
  const [assignOpen, setAssignOpen] = useState(false);
  const [memberId, setMemberId] = useState(members[0]?.id ?? "");
  const [planId, setPlanId] = useState(workoutPlans[0]?.id ?? "");
  const [trainerId, setTrainerId] = useState(trainers[0]?.id ?? "");
  const [startDate, setStartDate] = useState("2026-12-11");
  const [endDate, setEndDate] = useState("2027-02-05");
  const [frequency, setFrequency] = useState(4);
  const [notes, setNotes] = useState("");

  // Update Progress Modal
  const [editTarget, setEditTarget] = useState<WorkoutAssignment | null>(null);
  const [editPct, setEditPct] = useState(0);
  const [editStatus, setEditStatus] = useState<WorkoutAssignment["status"]>("Active");

  const scopedMembers = useMemo(() => filterByScope(members), [filterByScope, members]);
  const scopedTrainers = useMemo(() => filterByScope(trainers), [filterByScope, trainers]);
  const gymAssignments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return workoutAssignments.filter((a) => {
      if (a.gymId !== activeGymId && activeGymId !== "gym-2") return false;
      if (statusFilter !== "All" && a.status !== statusFilter) return false;
      if (
        q &&
        !a.memberName.toLowerCase().includes(q) &&
        !a.workoutPlanName.toLowerCase().includes(q) &&
        !a.trainerName.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [workoutAssignments, activeGymId, statusFilter, search]);

  const columns: ColumnDef<WorkoutAssignment>[] = [
    {
      key: "member",
      header: "Member",
      sortable: true,
      sortValue: (a) => a.memberName,
      render: (a) => (
        <Link href={`/members/${a.memberId}`} className="font-medium text-[#202C2B] hover:text-[#075B55]">
          {a.memberName}
        </Link>
      ),
    },
    {
      key: "plan",
      header: "Assigned Plan",
      render: (a) => (
        <div>
          <p className="text-xs font-medium text-[#202C2B]">{a.workoutPlanName}</p>
          <p className="text-[11px] text-[#84918D]">{a.frequencyPerWeek} days / week</p>
        </div>
      ),
    },
    {
      key: "trainer",
      header: "Assigned Trainer",
      render: (a) => <span className="text-xs text-[#202C2B]">{a.trainerName}</span>,
    },
    {
      key: "dates",
      header: "Start → End Date",
      render: (a) => (
        <span className="text-xs text-[#84918D]">
          {formatDate(a.startDate)} → {formatDate(a.endDate)}
        </span>
      ),
    },
    {
      key: "completion",
      header: "Completion",
      render: (a) => (
        <div className="w-28 space-y-1">
          <div className="flex justify-between text-[11px] font-semibold">
            <span>{a.completionPct}%</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#EEF2EA]">
            <div className="h-full rounded-full bg-[#075B55]" style={{ width: `${a.completionPct}%` }} />
          </div>
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (a) => <StatusBadge status={a.status} />,
    },
    {
      key: "actions",
      header: "Actions",
      className: "text-right",
      render: (a) => (
        <div className="flex items-center justify-end gap-1">
          <Button
            size="sm"
            variant="outline"
            className="h-7 px-2 text-xs"
            onClick={() => {
              setEditTarget(a);
              setEditPct(a.completionPct);
              setEditStatus(a.status);
            }}
          >
            <SlidersHorizontal className="h-3 w-3" />
            Update
          </Button>
          {a.status === "Active" && (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs text-[#27845C]"
              onClick={() => {
                updateWorkoutAssignment(a.id, { status: "Completed", completionPct: 100 });
                toast.success(`Marked ${a.memberName}'s plan Completed`);
              }}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      ),
    },
  ];

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    const mem = scopedMembers.find((m) => m.id === memberId) ?? scopedMembers[0];
    const plan = workoutPlans.find((p) => p.id === planId) ?? workoutPlans[0];
    const tr = scopedTrainers.find((t) => t.id === trainerId) ?? scopedTrainers[0];
    if (!mem || !plan) return;

    try {
      await assignWorkoutToMember({
        gymId: activeGymId,
        memberId: mem.id,
        memberName: mem.fullName,
        workoutPlanId: plan.id,
        workoutPlanName: plan.name,
        trainerId: tr?.id ?? "",
        trainerName: tr?.name ?? "Coach",
        startDate,
        endDate,
        frequencyPerWeek: frequency,
        completionPct: 0,
        status: "Active",
        personalInstructions: notes,
      });
      toast.success(`Assigned "${plan.name}" to ${mem.fullName}`);
      setNotes("");
      setAssignOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to assign workout plan");
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex flex-1 flex-wrap items-center gap-2.5 min-w-[260px]">
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#A3ADA8]" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search member, plan, trainer..."
                className="pl-9"
              />
            </div>
            <div className="w-40">
              <SelectField
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                options={[
                  { label: "All Statuses", value: "All" },
                  { label: "Active", value: "Active" },
                  { label: "Completed", value: "Completed" },
                  { label: "Paused", value: "Paused" },
                  { label: "Cancelled", value: "Cancelled" },
                ]}
              />
            </div>
          </div>
          <Button onClick={() => setAssignOpen(true)}>
            <Plus className="h-4 w-4" />
            Assign Workout Plan
          </Button>
        </CardContent>
      </Card>

      <DataTable
        data={gymAssignments}
        columns={columns}
        pageSize={8}
        emptyMessage="No workout assignments match your filters."
      />

      {/* Assign Modal */}
      <Dialog open={assignOpen} onOpenChange={setAssignOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Assign Workout Plan</DialogTitle>
            <DialogDescription>Link member, training plan, coach, and schedule window.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAssign} className="space-y-3">
            <div className="space-y-1">
              <Label>Member</Label>
              <SelectField
                value={memberId}
                onChange={(e) => setMemberId(e.target.value)}
                options={scopedMembers.map((m) => ({ label: `${m.fullName} (${m.memberCode})`, value: m.id }))}
              />
            </div>
            <div className="space-y-1">
              <Label>Workout Plan</Label>
              <SelectField
                value={planId}
                onChange={(e) => setPlanId(e.target.value)}
                options={workoutPlans.map((w) => ({ label: w.name, value: w.id }))}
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
            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1">
                <Label>Start Date</Label>
                <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} required />
              </div>
              <div className="space-y-1">
                <Label>End Date</Label>
                <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} required />
              </div>
              <div className="space-y-1">
                <Label>Days / Wk</Label>
                <Input
                  type="number"
                  min={1}
                  max={7}
                  value={frequency}
                  onChange={(e) => setFrequency(Number(e.target.value) || 4)}
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Personal Instructions</Label>
              <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setAssignOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">Assign Plan</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Update Completion Modal */}
      <Dialog open={Boolean(editTarget)} onOpenChange={(o) => !o && setEditTarget(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Update Workout Progress</DialogTitle>
            <DialogDescription>{editTarget?.memberName}</DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!editTarget) return;
              updateWorkoutAssignment(editTarget.id, {
                completionPct: Math.min(100, Math.max(0, editPct)),
                status: editStatus,
              });
              toast.success(`Updated completion for ${editTarget.memberName}`);
              setEditTarget(null);
            }}
            className="space-y-3"
          >
            <div className="space-y-1">
              <Label>Completion Percentage (%)</Label>
              <Input
                type="number"
                min={0}
                max={100}
                value={editPct}
                onChange={(e) => setEditPct(Number(e.target.value) || 0)}
              />
            </div>
            <div className="space-y-1">
              <Label>Assignment Status</Label>
              <SelectField
                value={editStatus}
                onChange={(e) => setEditStatus(e.target.value as WorkoutAssignment["status"])}
                options={[
                  { label: "Active", value: "Active" },
                  { label: "Completed", value: "Completed" },
                  { label: "Paused", value: "Paused" },
                  { label: "Cancelled", value: "Cancelled" },
                ]}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setEditTarget(null)}>
                Cancel
              </Button>
              <Button type="submit">Save Update</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
