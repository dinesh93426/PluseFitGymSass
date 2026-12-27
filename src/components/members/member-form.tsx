"use client";

import React, { useMemo, useState } from "react";
import Image from "next/image";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { Camera, CreditCard, Dumbbell, User } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SelectField } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Branch, Member, MembershipPlan, Trainer } from "@/types/gym";
import { formatINR, getInitials } from "@/lib/format";
import {
  BiometricRegistrationPanel,
  type BiometricDraftState,
} from "@/components/members/biometric-registration-panel";

const phoneRegex = /^(\+91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}$/;

export const memberFormSchema = z.object({
  fullName: z.string().min(2, "Full name must be at least 2 characters"),
  dateOfBirth: z.string().min(4, "Date of birth is required"),
  gender: z.enum(["Male", "Female", "Other"]),
  phone: z
    .string()
    .trim()
    .regex(phoneRegex, "Enter a valid 10-digit Indian mobile number (e.g. +91 98450 12345)"),
  email: z.string().email("Enter a valid email address"),
  address: z.string().min(5, "Residential address is required"),
  emergencyContact: z
    .string()
    .trim()
    .regex(phoneRegex, "Enter a valid emergency Indian mobile number"),
  branchId: z.string().min(1, "Select a branch"),
  currentPlanId: z.string().min(1, "Select a membership plan"),
  planStartDate: z.string().min(4, "Start date is required"),
  discountInr: z.coerce.number().min(0, "Discount cannot be negative").max(25000),
  paymentStatus: z.enum(["Paid", "Partial", "Pending"]),
  paymentMethod: z.enum(["UPI", "Cash", "Credit/Debit Card", "Bank Transfer"]),
  amountPaidNow: z.coerce.number().min(0, "Amount paid cannot be negative").optional(),
  goal: z.enum(["Fat Loss", "Muscle Gain", "Strength & Conditioning", "General Fitness", "Mobility"]),
  medicalNotes: z.string().optional(),
  assignedTrainerId: z.string().optional(),
  source: z.enum(["Walk-in", "Instagram Ads", "Referral", "Google Maps", "WhatsApp Bot", "Corporate"]),
  notes: z.string().optional(),
});

export type MemberFormValues = z.infer<typeof memberFormSchema>;

function getLocalDateInputValue(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function computeExpiryDate(startDateStr: string, durationMonths: number): string {
  const start = new Date(startDateStr);
  if (Number.isNaN(start.getTime())) return "";
  const end = new Date(start);
  end.setMonth(end.getMonth() + durationMonths);
  return end.toISOString().slice(0, 10);
}

export function MemberForm({
  initialMember,
  plans,
  trainers,
  branches,
  onSubmitValues,
  onCancel,
  submitLabel = "Register Member",
}: {
  initialMember?: Member | null;
  plans: MembershipPlan[];
  trainers: Trainer[];
  branches: Branch[];
  onSubmitValues: (
    values: MemberFormValues & {
      avatarUrl?: string;
      biometricDraft?: BiometricDraftState;
      planEndDate: string;
      planName: string;
      planPrice: number;
      finalAmount: number;
    }
  ) => void | Promise<void>;
  onCancel: () => void;
  submitLabel?: string;
}) {
  const [avatarPreview, setAvatarPreview] = useState<string | undefined>(initialMember?.avatarUrl);
  const [biometricDraft, setBiometricDraft] = useState<BiometricDraftState>({
    consentGiven: Boolean(initialMember?.biometricStatus?.consentGiven),
    consentText:
      "I consent to VYQORA and this gym branch encrypting and storing my fingerprint reference and protected face descriptor solely for automated branch attendance check-in. Profile photos are stored separately. I may decline and use QR code or Member ID check-in instead.",
    fingerprints: [],
    face: null,
  });

  const {
    register,
    handleSubmit,
    control,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<MemberFormValues>({
    resolver: zodResolver(memberFormSchema) as never,
    defaultValues: initialMember
      ? {
          fullName: initialMember.fullName,
          dateOfBirth: initialMember.dateOfBirth || "",
          gender: initialMember.gender,
          phone: initialMember.phone,
          email: initialMember.email,
          address: initialMember.address ?? `${initialMember.city}, India`,
          emergencyContact: initialMember.emergencyContact,
          branchId: initialMember.branchId,
          currentPlanId: initialMember.currentPlanId,
          planStartDate: initialMember.planStartDate,
          discountInr: initialMember.discountInr ?? 0,
          paymentStatus: initialMember.paymentStatus ?? "Paid",
          paymentMethod: "UPI",
          amountPaidNow: 0,
          goal: initialMember.goal,
          medicalNotes: initialMember.medicalNotes ?? "",
          assignedTrainerId: initialMember.assignedTrainerId ?? "",
          source: initialMember.source ?? "Walk-in",
          notes: initialMember.notes ?? "",
        }
      : {
          fullName: "",
          dateOfBirth: "",
          gender: "Male",
          phone: "+91 ",
          email: "",
          address: "",
          emergencyContact: "+91 ",
          branchId: branches[0]?.id ?? "",
          currentPlanId: plans[0]?.id ?? "",
          planStartDate: getLocalDateInputValue(new Date()),
          discountInr: 0,
          paymentStatus: "Pending",
          paymentMethod: "UPI",
          amountPaidNow: 0,
          goal: "Fat Loss",
          medicalNotes: "",
          assignedTrainerId: "",
          source: "Walk-in",
          notes: "",
        },
  });

  const watchedPlanId = useWatch({ control, name: "currentPlanId" });
  const watchedBranchId = useWatch({ control, name: "branchId" });
  const watchedStartDate = useWatch({ control, name: "planStartDate" });
  const watchedDiscount = Number(useWatch({ control, name: "discountInr" }) || 0);
  const watchedPaymentStatus = useWatch({ control, name: "paymentStatus" });
  const watchedAmountPaidNow = Number(useWatch({ control, name: "amountPaidNow" }) || 0);
  const watchedName = useWatch({ control, name: "fullName" }) || "New Member";

  const selectedPlan = useMemo(
    () => plans.find((p) => p.id === watchedPlanId) ?? plans[0],
    [plans, watchedPlanId]
  );

  const durationMonths = selectedPlan?.durationMonths ?? 1;
  const planPrice = selectedPlan?.priceInr ?? 0;
  const setupFee = selectedPlan?.setupFeeInr ?? 0;
  const taxPct = selectedPlan?.gstPct ?? 18;
  const taxableAmount = Math.max(0, planPrice + setupFee - watchedDiscount);
  const finalAmount = Math.round(taxableAmount * (1 + taxPct / 100) * 100) / 100;
  const expiryDate = computeExpiryDate(watchedStartDate, durationMonths);

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") setAvatarPreview(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const submitForm = (values: MemberFormValues) => {
    if (!initialMember && values.paymentStatus === "Partial") {
      const amountPaidNow = values.amountPaidNow ?? 0;
      if (amountPaidNow <= 0) {
        setError("amountPaidNow", { message: "Enter the amount received" });
        return;
      }
      if (amountPaidNow >= finalAmount) {
        setError("amountPaidNow", {
          message: "Amount must be less than the total payable amount. Select Paid if paid in full.",
        });
        return;
      }
    }

    return onSubmitValues({
      ...values,
      avatarUrl: avatarPreview,
      biometricDraft,
      planEndDate: expiryDate,
      planName: selectedPlan?.name ?? "Monthly Flex",
      planPrice,
      finalAmount,
    });
  };

  return (
    <form onSubmit={handleSubmit(submitForm)} className="space-y-6">
      {/* Section 1: Personal Information */}
      <Card>
        <CardHeader className="border-b border-[#E4EAE5] pb-3">
          <div className="flex items-center gap-2">
            <User className="h-4 w-4 text-[#075B55]" />
            <div>
              <CardTitle>Personal Information</CardTitle>
              <CardDescription>Identity, photo, contact details &amp; emergency number</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="pt-4 space-y-4">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            {avatarPreview ? (
              <Image
                src={avatarPreview}
                alt="Member avatar"
                width={64}
                height={64}
                unoptimized
                className="h-16 w-16 rounded-2xl border border-[#E4EAE5] object-cover"
              />
            ) : (
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#E8F3EF] text-lg font-bold text-[#075B55]">
                {getInitials(watchedName)}
              </div>
            )}
            <div className="space-y-1">
              <Label className="block">Profile Photo</Label>
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] px-3 py-1.5 text-xs font-medium text-[#202C2B] hover:bg-white">
                <Camera className="h-3.5 w-3.5 text-[#075B55]" />
                <span>Upload Photo</span>
                <input type="file" accept="image/*" onChange={handlePhotoUpload} className="hidden" />
              </label>
              <p className="text-[11px] text-[#84918D]">JPG or PNG up to 2 MB (optional)</p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="space-y-1.5 sm:col-span-2 lg:col-span-1">
              <Label>Full Name *</Label>
              <Input {...register("fullName")} placeholder="e.g. Aarav Sharma" />
              {errors.fullName && <p className="text-xs text-[#D96C6C]">{errors.fullName.message}</p>}
            </div>

            <div className="space-y-1.5">
              <Label>Date of Birth *</Label>
              <Input type="date" {...register("dateOfBirth")} />
              {errors.dateOfBirth && <p className="text-xs text-[#D96C6C]">{errors.dateOfBirth.message}</p>}
            </div>

            <div className="space-y-1.5">
              <Label>Gender *</Label>
              <SelectField
                {...register("gender")}
                options={[
                  { label: "Male", value: "Male" },
                  { label: "Female", value: "Female" },
                  { label: "Other", value: "Other" },
                ]}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Phone Number (India) *</Label>
              <Input {...register("phone")} placeholder="+91 98450 12345" />
              {errors.phone && <p className="text-xs text-[#D96C6C]">{errors.phone.message}</p>}
            </div>

            <div className="space-y-1.5">
              <Label>Email Address *</Label>
              <Input type="email" {...register("email")} placeholder="member@example.com" />
              {errors.email && <p className="text-xs text-[#D96C6C]">{errors.email.message}</p>}
            </div>

            <div className="space-y-1.5">
              <Label>Emergency Contact *</Label>
              <Input {...register("emergencyContact")} placeholder="+91 98450 99000" />
              {errors.emergencyContact && (
                <p className="text-xs text-[#D96C6C]">{errors.emergencyContact.message}</p>
              )}
            </div>

            <div className="space-y-1.5 sm:col-span-2 lg:col-span-3">
              <Label>Residential Address *</Label>
              <Input
                {...register("address")}
                placeholder="e.g. 12th Main, HAL 2nd Stage, Indiranagar, Bengaluru 560038"
              />
              {errors.address && <p className="text-xs text-[#D96C6C]">{errors.address.message}</p>}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Section 2: Membership Information */}
      <Card>
        <CardHeader className="border-b border-[#E4EAE5] pb-3">
          <div className="flex items-center gap-2">
            <CreditCard className="h-4 w-4 text-[#075B55]" />
            <div>
              <CardTitle>Membership Information</CardTitle>
              <CardDescription>
                {initialMember
                  ? "Plan changes create a new membership; manage existing payment status in Payments & Billing."
                  : "Plan selection, billing duration, discount & payment status"}
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="pt-4 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1.5">
              <Label>Home Branch *</Label>
              <SelectField
                {...register("branchId")}
                options={branches.map((b) => ({ label: `${b.name} (${b.city})`, value: b.id }))}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Membership Plan *</Label>
              <SelectField
                {...register("currentPlanId")}
                options={plans.map((p) => ({
                  label: `${p.name} — ${formatINR(p.priceInr)}`,
                  value: p.id,
                }))}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Start Date *</Label>
              <Input type="date" {...register("planStartDate")} />
            </div>

            <div className="space-y-1.5">
              <Label>Expiry Date (Auto)</Label>
              <Input value={expiryDate} readOnly className="bg-[#EEF2EA] font-mono text-[#84918D]" />
            </div>

            <div className="space-y-1.5">
              <Label>Duration</Label>
              <Input
                value={`${durationMonths} ${durationMonths === 1 ? "Month" : "Months"}`}
                readOnly
                className="bg-[#EEF2EA]"
              />
            </div>

            <div className="space-y-1.5">
              <Label>Base Plan Price (INR)</Label>
              <Input value={formatINR(planPrice)} readOnly className="bg-[#EEF2EA] font-mono" />
            </div>

            <div className="space-y-1.5">
              <Label>Registration Fee (INR)</Label>
              <Input value={formatINR(setupFee)} readOnly className="bg-[#EEF2EA] font-mono" />
            </div>

            <div className="space-y-1.5">
              <Label>Discount (INR)</Label>
              <Input type="number" min={0} {...register("discountInr")} />
              {errors.discountInr && <p className="text-xs text-[#D96C6C]">{errors.discountInr.message}</p>}
            </div>

            <div className="space-y-1.5">
              <Label>
                {initialMember ? "Payment Status (manage in Payments & Billing)" : "Payment Status *"}
              </Label>
              <SelectField
                {...register("paymentStatus")}
                disabled={Boolean(initialMember)}
                options={[
                  { label: "Paid", value: "Paid" },
                  { label: "Partial", value: "Partial" },
                  { label: "Pending", value: "Pending" },
                ]}
              />
            </div>

            {!initialMember && watchedPaymentStatus !== "Pending" && (
              <div className="space-y-1.5">
                <Label>Payment Method *</Label>
                <SelectField
                  {...register("paymentMethod")}
                  options={[
                    { label: "UPI", value: "UPI" },
                    { label: "Cash", value: "Cash" },
                    { label: "Credit/Debit Card", value: "Credit/Debit Card" },
                    { label: "Bank Transfer", value: "Bank Transfer" },
                  ]}
                />
              </div>
            )}

            {!initialMember && watchedPaymentStatus === "Partial" && (
              <div className="space-y-1.5">
                <Label htmlFor="amountPaidNow">Amount Received Now (INR) *</Label>
                <Input
                  id="amountPaidNow"
                  type="number"
                  min={0}
                  step="0.01"
                  {...register("amountPaidNow")}
                />
                {errors.amountPaidNow && (
                  <p className="text-xs text-[#D96C6C]">{errors.amountPaidNow.message}</p>
                )}
              </div>
            )}
          </div>

          {!initialMember && watchedPaymentStatus === "Partial" && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E4EAE5] bg-white px-4 py-3 text-xs">
              <span className="text-[#84918D]">
                Amount received: <strong>{formatINR(Math.max(0, watchedAmountPaidNow))}</strong>
              </span>
              <span className="text-[#84918D]">
                Remaining balance:{" "}
                <strong className="text-[#202C2B]">
                  {formatINR(Math.max(0, finalAmount - watchedAmountPaidNow))}
                </strong>
              </span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#A8D5C8] bg-[#E8F3EF] px-4 py-3 text-xs">
            <span className="text-[#84918D]">
              Final Payable Amount (incl. {taxPct}% GST) for <strong>{selectedPlan?.name}</strong>:
            </span>
            <span className="text-lg font-bold text-[#075B55] tabular-nums">
              {formatINR(finalAmount)}
            </span>
          </div>
        </CardContent>
      </Card>

      {/* Section 3: Additional Information */}
      <Card>
        <CardHeader className="border-b border-[#E4EAE5] pb-3">
          <div className="flex items-center gap-2">
            <Dumbbell className="h-4 w-4 text-[#075B55]" />
            <div>
              <CardTitle>Additional Information</CardTitle>
              <CardDescription>Fitness goals, medical disclosures, trainer &amp; acquisition source</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="pt-4 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label>Fitness Goal *</Label>
              <SelectField
                {...register("goal")}
                options={[
                  { label: "Fat Loss", value: "Fat Loss" },
                  { label: "Muscle Gain", value: "Muscle Gain" },
                  { label: "Strength & Conditioning", value: "Strength & Conditioning" },
                  { label: "General Fitness", value: "General Fitness" },
                  { label: "Mobility", value: "Mobility" },
                ]}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Assigned Trainer</Label>
              <SelectField
                {...register("assignedTrainerId")}
                options={[
                  { label: "Unassigned", value: "" },
                  ...trainers.map((t) => ({ label: `${t.name} (${t.specialty})`, value: t.id })),
                ]}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Member Source</Label>
              <SelectField
                {...register("source")}
                options={["Walk-in", "Instagram Ads", "Referral", "Google Maps", "WhatsApp Bot", "Corporate"].map(
                  (s) => ({ label: s, value: s })
                )}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Medical Notes</Label>
              <Textarea
                {...register("medicalNotes")}
                placeholder="Allergies, knee/back history, blood pressure..."
                rows={3}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Internal Desk / Coach Notes</Label>
              <Textarea
                {...register("notes")}
                placeholder="Preferred training slot, corporate ID, follow-up reminder..."
                rows={3}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Section 4: Biometric Registration (Photo, Fingerprint, Face Recognition) */}
      <BiometricRegistrationPanel
        branchId={watchedBranchId || branches[0]?.id || ""}
        memberName={watchedName}
        avatarPreview={avatarPreview}
        onAvatarChange={setAvatarPreview}
        draftState={initialMember ? undefined : biometricDraft}
        onDraftChange={initialMember ? undefined : setBiometricDraft}
        existingMemberId={initialMember?.id}
      />

      <div className="flex items-center justify-end gap-3">
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Saving..." : submitLabel}
        </Button>
      </div>
    </form>
  );
}
