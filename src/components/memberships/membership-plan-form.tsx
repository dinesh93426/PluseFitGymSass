"use client";

import React, { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SelectField } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Branch, MembershipPlan } from "@/types/gym";
import { formatINR } from "@/lib/format";

const planFormSchema = z.object({
  name: z.string().min(2, "Plan name is required"),
  code: z.string().min(2, "Plan code is required"),
  description: z.string().min(5, "Description is required"),
  category: z.enum(["Standard", "Transformation", "Premium", "Personal Training", "Couple"]),
  durationValue: z.coerce.number().min(1, "Duration must be at least 1"),
  durationUnit: z.enum(["days", "months", "years"]),
  originalPriceInr: z.coerce.number().min(100, "Base price must be ≥ ₹100"),
  discountInr: z.coerce.number().min(0),
  setupFeeInr: z.coerce.number().min(0),
  gstPct: z.coerce.number().min(0).max(28),
  maxAttendancePerDay: z.coerce.number().min(1).max(10),
  freezeLimitDays: z.coerce.number().min(0).max(90),
  ptSessionsIncluded: z.coerce.number().min(0).max(100),
});

type PlanFormValues = z.infer<typeof planFormSchema>;

export function MembershipPlanForm({
  initialPlan,
  branches,
  onSubmitValues,
  onCancel,
  isSubmitting = false,
}: {
  initialPlan?: MembershipPlan | null;
  branches: Branch[];
  onSubmitValues: (
    data: Omit<MembershipPlan, "id" | "gymId" | "activeSubscribers">
  ) => Promise<void>;
  onCancel: () => void;
  isSubmitting?: boolean;
}) {
  const [allowedBranches, setAllowedBranches] = useState<string[]>(
    initialPlan?.allowedBranchIds ?? branches.map((b) => b.id)
  );
  const [ptAccess, setPtAccess] = useState(initialPlan?.personalTrainingAccess ?? false);
  const [classAccess, setClassAccess] = useState(initialPlan?.groupClassAccess ?? true);
  const [lockerAccess, setLockerAccess] = useState(initialPlan?.lockerAccess ?? true);
  const [freezeAvail, setFreezeAvail] = useState(initialPlan?.freezeAvailable ?? true);
  const [transferAvail, setTransferAvail] = useState(initialPlan?.transferAvailable ?? true);
  const [isActive, setIsActive] = useState(initialPlan?.isActive ?? true);

  const {
    register,
    handleSubmit,
    control,
    formState: { errors },
  } = useForm<PlanFormValues>({
    resolver: zodResolver(planFormSchema) as never,
    defaultValues: initialPlan
      ? {
          name: initialPlan.name,
          code: initialPlan.code,
          description: initialPlan.description,
          category: initialPlan.category ?? "Standard",
          durationValue: initialPlan.durationValue ?? initialPlan.durationMonths,
          durationUnit: initialPlan.durationUnit ?? "months",
          originalPriceInr: initialPlan.originalPriceInr ?? initialPlan.priceInr,
          discountInr: initialPlan.discountInr ?? 0,
          setupFeeInr: initialPlan.setupFeeInr,
          gstPct: initialPlan.gstPct,
          maxAttendancePerDay: initialPlan.maxAttendancePerDay ?? 2,
          freezeLimitDays: initialPlan.freezeLimitDays,
          ptSessionsIncluded: initialPlan.ptSessionsIncluded,
        }
      : {
          name: "",
          code: "",
          description: "",
          category: "Standard",
          durationValue: 3,
          durationUnit: "months",
          originalPriceInr: 3000,
          discountInr: 300,
          setupFeeInr: 0,
          gstPct: 18,
          maxAttendancePerDay: 2,
          freezeLimitDays: 7,
          ptSessionsIncluded: 1,
        },
  });

  const basePrice = Number(useWatch({ control, name: "originalPriceInr" }) || 0);
  const discount = Number(useWatch({ control, name: "discountInr" }) || 0);
  const regFee = Number(useWatch({ control, name: "setupFeeInr" }) || 0);
  const finalPrice = Math.max(0, basePrice - discount);

  const toggleBranch = (id: string) => {
    setAllowedBranches((prev) =>
      prev.includes(id) ? prev.filter((b) => b !== id) : [...prev, id]
    );
  };

  const handleSave = async (values: PlanFormValues) => {
    const durationMonths =
      values.durationUnit === "years"
        ? values.durationValue * 12
        : values.durationUnit === "days"
          ? Math.max(1, Math.round(values.durationValue / 30))
          : values.durationValue;

    await onSubmitValues({
      name: values.name,
      code: values.code.toUpperCase(),
      description: values.description,
      category: values.category,
      durationMonths,
      durationValue: values.durationValue,
      durationUnit: values.durationUnit,
      originalPriceInr: values.originalPriceInr,
      discountInr: values.discountInr,
      priceInr: Math.max(0, values.originalPriceInr - values.discountInr),
      setupFeeInr: values.setupFeeInr,
      gstPct: values.gstPct,
      maxAttendancePerDay: values.maxAttendancePerDay,
      allowedBranchIds: allowedBranches,
      accessScope: allowedBranches.length > 1 ? "All Branches" : "Single Branch",
      freezeLimitDays: freezeAvail ? values.freezeLimitDays : 0,
      ptSessionsIncluded: values.ptSessionsIncluded,
      personalTrainingAccess: ptAccess,
      groupClassAccess: classAccess,
      lockerAccess,
      freezeAvailable: freezeAvail,
      transferAvailable: transferAvail,
      isActive,
    });
  };

  return (
    <form onSubmit={handleSubmit(handleSave)} className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="space-y-1 sm:col-span-2">
          <Label>Plan Name *</Label>
          <Input {...register("name")} placeholder="e.g. Premium Annual VIP" />
          {errors.name && <p className="text-xs text-[#D96C6C]">{errors.name.message}</p>}
        </div>
        <div className="space-y-1">
          <Label>Code *</Label>
          <Input {...register("code")} placeholder="PREM-ANN" />
        </div>

        <div className="space-y-1">
          <Label>Category</Label>
          <SelectField
            {...register("category")}
            options={["Standard", "Transformation", "Premium", "Personal Training", "Couple"].map((c) => ({
              label: c,
              value: c,
            }))}
          />
        </div>
        <div className="space-y-1">
          <Label>Duration *</Label>
          <Input type="number" min={1} {...register("durationValue")} />
        </div>
        <div className="space-y-1">
          <Label>Duration Unit</Label>
          <SelectField
            {...register("durationUnit")}
            options={[
              { label: "Months", value: "months" },
              { label: "Days", value: "days" },
              { label: "Years", value: "years" },
            ]}
          />
        </div>

        <div className="space-y-1">
          <Label>Base Price (₹) *</Label>
          <Input type="number" min={100} {...register("originalPriceInr")} />
        </div>
        <div className="space-y-1">
          <Label>Discount (₹)</Label>
          <Input type="number" min={0} {...register("discountInr")} />
        </div>
        <div className="space-y-1">
          <Label>Registration Fee (₹)</Label>
          <Input type="number" min={0} {...register("setupFeeInr")} />
        </div>

        <div className="space-y-1">
          <Label>Tax % (GST)</Label>
          <Input type="number" min={0} max={28} {...register("gstPct")} />
        </div>
        <div className="space-y-1">
          <Label>Max Check-ins / Day</Label>
          <Input type="number" min={1} max={10} {...register("maxAttendancePerDay")} />
        </div>
        <div className="space-y-1">
          <Label>Freeze Limit (Days)</Label>
          <Input type="number" min={0} max={90} {...register("freezeLimitDays")} />
        </div>

        <div className="space-y-1">
          <Label>PT Sessions Included</Label>
          <Input type="number" min={0} {...register("ptSessionsIncluded")} />
        </div>
        <div className="space-y-1 sm:col-span-2">
          <Label>Plan Description *</Label>
          <Textarea {...register("description")} rows={2} placeholder="Key inclusions & access perks..." />
          {errors.description && <p className="text-xs text-[#D96C6C]">{errors.description.message}</p>}
        </div>
      </div>

      {/* Live Price Preview */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#A8D5C8] bg-[#E8F3EF] px-4 py-2.5 text-xs">
        <span>
          Final Plan Price: <strong className="text-[#075B55] text-sm tabular-nums">{formatINR(finalPrice)}</strong>
          {regFee > 0 && <span className="ml-2 text-[#84918D]">(+ {formatINR(regFee)} reg. fee)</span>}
        </span>
        <span className="text-[#84918D]">Tax: {useWatch({ control, name: "gstPct" })}% GST</span>
      </div>

      {/* Allowed Branches */}
      <div className="space-y-1.5">
        <Label>Allowed Branches</Label>
        <div className="flex flex-wrap gap-2">
          {branches.map((b) => {
            const active = allowedBranches.includes(b.id);
            return (
              <label
                key={b.id}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs ${
                  active ? "border-[#075B55] bg-[#E8F3EF] text-[#075B55]" : "border-[#E4EAE5] bg-white text-[#84918D]"
                }`}
              >
                <input
                  type="checkbox"
                  checked={active}
                  onChange={() => toggleBranch(b.id)}
                  className="accent-[#075B55]"
                />
                {b.name}
              </label>
            );
          })}
        </div>
      </div>

      {/* Access Toggles */}
      <div className="grid grid-cols-2 gap-3 rounded-xl border border-[#E4EAE5] bg-[#EEF2EA] p-3 sm:grid-cols-3 text-xs">
        {[
          { label: "Personal Training", val: ptAccess, set: setPtAccess },
          { label: "Group Classes", val: classAccess, set: setClassAccess },
          { label: "Locker Access", val: lockerAccess, set: setLockerAccess },
          { label: "Freeze Allowed", val: freezeAvail, set: setFreezeAvail },
          { label: "Transfer Allowed", val: transferAvail, set: setTransferAvail },
          { label: "Plan Active", val: isActive, set: setIsActive },
        ].map((t) => (
          <div key={t.label} className="flex items-center justify-between gap-2">
            <span className="font-medium text-[#202C2B]">{t.label}</span>
            <Switch checked={t.val} onCheckedChange={t.set} />
          </div>
        ))}
      </div>

      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="outline" onClick={onCancel} disabled={isSubmitting}>Cancel</Button>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Saving…" : initialPlan ? "Save Plan" : "Create Plan"}
        </Button>
      </div>
    </form>
  );
}
