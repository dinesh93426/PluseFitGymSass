"use client";

import React, { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { SelectField } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { GymClass, GymClassCategory } from "@/types/gym";
import { toast } from "sonner";

export const CLASS_CATEGORIES: GymClassCategory[] = [
  "Yoga",
  "Zumba",
  "HIIT",
  "CrossFit",
  "Strength Training",
  "Spin Cycling",
  "Pilates",
  "Boxing",
  "Functional Training",
  "Aerobics",
];

interface ClassFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingClass?: GymClass | null;
  defaultDay?: GymClass["dayOfWeek"];
  defaultDate?: string;
}

export function ClassFormDialog({
  open,
  onOpenChange,
  editingClass,
  defaultDay = "Fri",
  defaultDate = "2026-12-11",
}: ClassFormDialogProps) {
  const { activeGymId, gymBranches } = useTenantContext();
  const trainers = useGymStore((s) => s.trainers);
  const plans = useGymStore((s) => s.plans);
  const classSettings = useGymStore((s) => s.classSettings);
  const createOrUpdateClass = useGymStore((s) => s.createOrUpdateClass);

  const gymTrainers = useMemo(
    () => trainers.filter((t) => t.gymId === activeGymId || activeGymId === "gym-2"),
    [trainers, activeGymId]
  );
  const gymPlans = useMemo(
    () => plans.filter((p) => p.gymId === activeGymId || activeGymId === "gym-2"),
    [plans, activeGymId]
  );

  const [title, setTitle] = useState(editingClass?.title ?? "");
  const [description, setDescription] = useState(editingClass?.description ?? "");
  const [category, setCategory] = useState<GymClassCategory>(editingClass?.category ?? "HIIT");
  const [imageUrl, setImageUrl] = useState(editingClass?.imageUrl ?? "");
  const [difficulty, setDifficulty] = useState<"Beginner" | "Intermediate" | "Advanced">(
    editingClass?.difficulty ?? "Beginner"
  );
  const [trainerId, setTrainerId] = useState(editingClass?.trainerId ?? gymTrainers[0]?.id ?? "");
  const [branchId, setBranchId] = useState(editingClass?.branchId ?? gymBranches[0]?.id ?? "");
  const [sessionDate, setSessionDate] = useState(editingClass?.sessionDate ?? defaultDate);
  const [dayOfWeek, setDayOfWeek] = useState<GymClass["dayOfWeek"]>(editingClass?.dayOfWeek ?? defaultDay);
  const [startTime, setStartTime] = useState(editingClass?.startTime ?? "07:00 AM");
  const [endTime, setEndTime] = useState(editingClass?.endTime ?? "07:50 AM");
  const [durationMin, setDurationMin] = useState(editingClass?.durationMin ?? classSettings.defaultDurationMin);
  const [recurrence, setRecurrence] = useState<"One-time" | "Daily" | "Weekly">(
    editingClass?.recurrence ?? "Weekly"
  );
  const [studioRoom, setStudioRoom] = useState(editingClass?.studioRoom ?? "Turf Arena A");
  const [capacity, setCapacity] = useState(editingClass?.capacity ?? 18);
  const [minParticipants, setMinParticipants] = useState(editingClass?.minParticipants ?? 3);
  const [waitlistCapacity, setWaitlistCapacity] = useState(
    editingClass?.waitlistCapacity ?? classSettings.defaultWaitlistCapacity
  );
  const [isPaid, setIsPaid] = useState(editingClass?.isPaid ?? false);
  const [priceInr, setPriceInr] = useState(editingClass?.priceInr ?? 399);
  const [membershipEligibleOnly, setMembershipEligibleOnly] = useState(
    editingClass?.membershipEligibleOnly ?? true
  );
  const [includedPlanIds, setIncludedPlanIds] = useState<string[]>(
    editingClass?.includedPlanIds ?? gymPlans.map((p) => p.id)
  );

  const togglePlan = (id: string) => {
    setIncludedPlanIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const tr = gymTrainers.find((t) => t.id === trainerId) ?? gymTrainers[0];
    const res = createOrUpdateClass(
      {
        gymId: activeGymId,
        branchId: branchId || gymBranches[0]?.id || "br-1",
        title: title.trim(),
        description: description.trim(),
        imageUrl: imageUrl.trim() || undefined,
        category,
        difficulty,
        trainerId: tr?.id ?? "tr-1",
        trainerName: tr?.name ?? "Coach",
        dayOfWeek,
        sessionDate,
        startTime,
        endTime,
        durationMin,
        recurrence,
        studioRoom,
        capacity,
        minParticipants,
        waitlistCapacity,
        isPaid,
        priceInr: isPaid ? priceInr : 0,
        membershipEligibleOnly,
        includedPlanIds,
        isActive: editingClass?.isActive ?? true,
        status: editingClass?.status ?? "Scheduled",
      },
      editingClass?.id
    );

    if (!res.ok) {
      toast.error(res.message);
      return;
    }
    toast.success(res.message);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[88vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{editingClass ? "Edit Group Class" : "Create Group Class"}</DialogTitle>
          <DialogDescription>
            Configure class details, trainer scheduling (with conflict guard), capacity, and pricing.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-5 text-xs">
          {/* Basic Details */}
          <div className="space-y-3 rounded-xl border border-[#E4EAE5] p-4">
            <p className="text-xs font-bold uppercase tracking-wider text-[#84918D]">1. Basic Details</p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Class Name *</Label>
                <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g., Sunrise Power Yoga" required />
              </div>
              <div className="space-y-1">
                <Label>Category</Label>
                <SelectField
                  value={category}
                  onChange={(e) => setCategory(e.target.value as GymClassCategory)}
                  options={CLASS_CATEGORIES.map((c) => ({ label: c, value: c }))}
                />
              </div>
              <div className="space-y-1">
                <Label>Difficulty Level</Label>
                <SelectField
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value as "Beginner" | "Intermediate" | "Advanced")}
                  options={["Beginner", "Intermediate", "Advanced"].map((d) => ({ label: d, value: d }))}
                />
              </div>
              <div className="space-y-1">
                <Label>Class Image URL (Optional)</Label>
                <Input value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} placeholder="https://..." />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label>Description</Label>
                <Textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
              </div>
            </div>
          </div>

          {/* Scheduling */}
          <div className="space-y-3 rounded-xl border border-[#E4EAE5] p-4">
            <p className="text-xs font-bold uppercase tracking-wider text-[#84918D]">2. Scheduling</p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <div className="space-y-1 sm:col-span-2">
                <Label>Assigned Trainer</Label>
                <SelectField
                  value={trainerId}
                  onChange={(e) => setTrainerId(e.target.value)}
                  options={gymTrainers.map((t) => ({ label: `${t.name} (${t.specialty})`, value: t.id }))}
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label>Branch</Label>
                <SelectField
                  value={branchId}
                  onChange={(e) => setBranchId(e.target.value)}
                  options={gymBranches.map((b) => ({ label: b.name, value: b.id }))}
                />
              </div>
              <div className="space-y-1">
                <Label>Class Date</Label>
                <Input type="date" value={sessionDate} onChange={(e) => setSessionDate(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Day of Week</Label>
                <SelectField
                  value={dayOfWeek}
                  onChange={(e) => setDayOfWeek(e.target.value as GymClass["dayOfWeek"])}
                  options={["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => ({ label: d, value: d }))}
                />
              </div>
              <div className="space-y-1">
                <Label>Start Time</Label>
                <Input value={startTime} onChange={(e) => setStartTime(e.target.value)} placeholder="07:00 AM" required />
              </div>
              <div className="space-y-1">
                <Label>End Time</Label>
                <Input value={endTime} onChange={(e) => setEndTime(e.target.value)} placeholder="07:50 AM" />
              </div>
              <div className="space-y-1">
                <Label>Duration (Min)</Label>
                <Input
                  type="number"
                  min={15}
                  max={180}
                  value={durationMin}
                  onChange={(e) => setDurationMin(Number(e.target.value) || 45)}
                />
              </div>
              <div className="space-y-1">
                <Label>Recurrence</Label>
                <SelectField
                  value={recurrence}
                  onChange={(e) => setRecurrence(e.target.value as "One-time" | "Daily" | "Weekly")}
                  options={["One-time", "Daily", "Weekly"].map((r) => ({ label: r, value: r }))}
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label>Studio / Zone</Label>
                <Input value={studioRoom} onChange={(e) => setStudioRoom(e.target.value)} required />
              </div>
            </div>
          </div>

          {/* Capacity & Pricing */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-3 rounded-xl border border-[#E4EAE5] p-4">
              <p className="text-xs font-bold uppercase tracking-wider text-[#84918D]">3. Capacity</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <div className="space-y-1">
                  <Label>Max Cap</Label>
                  <Input type="number" min={1} value={capacity} onChange={(e) => setCapacity(Number(e.target.value) || 1)} />
                </div>
                <div className="space-y-1">
                  <Label>Min Cap</Label>
                  <Input
                    type="number"
                    min={1}
                    value={minParticipants}
                    onChange={(e) => setMinParticipants(Number(e.target.value) || 1)}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Waitlist</Label>
                  <Input
                    type="number"
                    min={0}
                    value={waitlistCapacity}
                    onChange={(e) => setWaitlistCapacity(Number(e.target.value) || 0)}
                  />
                </div>
              </div>
            </div>

            <div className="space-y-3 rounded-xl border border-[#E4EAE5] p-4">
              <p className="text-xs font-bold uppercase tracking-wider text-[#84918D]">4. Pricing &amp; Eligibility</p>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label>Class Type</Label>
                  <SelectField
                    value={isPaid ? "Paid" : "Free"}
                    onChange={(e) => setIsPaid(e.target.value === "Paid")}
                    options={[
                      { label: "Free / Included", value: "Free" },
                      { label: "Paid Add-on", value: "Paid" },
                    ]}
                  />
                </div>
                {isPaid ? (
                  <div className="space-y-1">
                    <Label>Price (₹)</Label>
                    <Input type="number" value={priceInr} onChange={(e) => setPriceInr(Number(e.target.value) || 0)} />
                  </div>
                ) : null}
              </div>
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={membershipEligibleOnly}
                  onChange={(e) => setMembershipEligibleOnly(e.target.checked)}
                  className="h-3.5 w-3.5 accent-[#075B55]"
                />
                Require active membership to book
              </label>
              <div className="flex flex-wrap gap-1">
                {gymPlans.slice(0, 4).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => togglePlan(p.id)}
                    className={`rounded border px-2 py-0.5 text-[10px] cursor-pointer ${
                      includedPlanIds.includes(p.id)
                        ? "border-[#075B55] bg-[#E8F3EF] text-[#EA580C]"
                        : "border-[#E4EAE5] bg-white text-[#84918D]"
                    }`}
                  >
                    {p.name}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit">{editingClass ? "Save Changes" : "Create Class"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
