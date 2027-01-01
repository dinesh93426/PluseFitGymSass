"use client";

import React from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { ClipboardList, User } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SelectField } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Branch, Lead, LeadSource, MembershipPlan } from "@/types/gym";
import { getLocalYmd } from "@/lib/format";

const phoneRegex = /^(\+91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}$/;

export const LEAD_SOURCES: LeadSource[] = [
  "Website",
  "Walk-in",
  "Instagram",
  "Facebook",
  "Google",
  "Referral",
  "WhatsApp",
  "Advertisement",
  "Other",
];

const leadFormSchema = z.object({
  fullName: z.string().min(2, "Full name is required"),
  phone: z.string().trim().regex(phoneRegex, "Enter a valid 10-digit Indian mobile number"),
  email: z.string().email("Enter a valid email address"),
  age: z.coerce.number().min(14).max(85).optional(),
  gender: z.enum(["Male", "Female", "Other"]),
  location: z.string().min(2, "Location is required"),
  branchId: z.string().min(1, "Select branch"),
  interestPlan: z.string().min(2, "Select plan"),
  fitnessGoal: z.string().min(2, "Select goal"),
  preferredJoiningDate: z.string().optional(),
  preferredContactMethod: z.enum(["Phone Call", "WhatsApp", "Email", "In-person"]),
  source: z.enum([
    "Website",
    "Walk-in",
    "Instagram",
    "Facebook",
    "Google",
    "Referral",
    "WhatsApp",
    "Advertisement",
    "Other",
  ]),
  assignedTo: z.string().min(2, "Assign staff member"),
  budgetRange: z.string().optional(),
  estimatedValue: z.coerce.number().min(500),
  notes: z.string().optional(),
});

export type LeadFormValues = z.infer<typeof leadFormSchema>;

export function LeadForm({
  initialLead,
  branches,
  plans,
  staffNames,
  onSubmitValues,
  onCancel,
  submitLabel = "Create Lead",
}: {
  initialLead?: Lead | null;
  branches: Branch[];
  plans: MembershipPlan[];
  staffNames: string[];
  onSubmitValues: (values: LeadFormValues) => void;
  onCancel: () => void;
  submitLabel?: string;
}) {
  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<LeadFormValues>({
    resolver: zodResolver(leadFormSchema) as never,
    defaultValues: initialLead
      ? {
          fullName: initialLead.fullName,
          phone: initialLead.phone,
          email: initialLead.email,
          age: initialLead.age ?? 27,
          gender: initialLead.gender ?? "Male",
          location: initialLead.location ?? "Indiranagar, Bengaluru",
          branchId: initialLead.branchId,
          interestPlan: initialLead.interestPlan,
          fitnessGoal: initialLead.fitnessGoal ?? "Fat Loss",
          preferredJoiningDate: initialLead.preferredJoiningDate ?? getLocalYmd(3),
          preferredContactMethod: initialLead.preferredContactMethod ?? "WhatsApp",
          source: initialLead.source,
          assignedTo: initialLead.assignedTo,
          budgetRange: initialLead.budgetRange ?? "₹5,000 – ₹10,000",
          estimatedValue: initialLead.estimatedValue,
          notes: initialLead.notes,
        }
      : {
          fullName: "",
          phone: "+91 ",
          email: "",
          age: 26,
          gender: "Male",
          location: branches[0]?.city ?? "Bengaluru",
          branchId: branches[0]?.id ?? "",
          interestPlan: plans[1]?.name ?? "Quarterly Pro",
          fitnessGoal: "Fat Loss",
          preferredJoiningDate: getLocalYmd(3),
          preferredContactMethod: "WhatsApp",
          source: "Walk-in",
          assignedTo: staffNames[0] ?? "Priya Menon",
          budgetRange: "₹2,500 – ₹10,000",
          estimatedValue: plans[1]?.priceInr ?? 2700,
          notes: "",
        },
  });

  return (
    <form onSubmit={handleSubmit(onSubmitValues)} className="space-y-5">
      {/* Personal Info */}
      <Card>
        <CardHeader className="border-b border-[#E4EAE5] pb-3">
          <CardTitle className="flex items-center gap-2 text-sm">
            <User className="h-4 w-4 text-[#075B55]" />
            Personal Information
          </CardTitle>
          <CardDescription>Prospect contact &amp; demographic details</CardDescription>
        </CardHeader>
        <CardContent className="pt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 text-xs">
          <div className="space-y-1">
            <Label>Full Name *</Label>
            <Input {...register("fullName")} placeholder="e.g. Rohan Sharma" />
            {errors.fullName && <p className="text-xs text-[#D96C6C]">{errors.fullName.message}</p>}
          </div>
          <div className="space-y-1">
            <Label>Phone Number (India) *</Label>
            <Input {...register("phone")} placeholder="+91 98450 12345" />
            {errors.phone && <p className="text-xs text-[#D96C6C]">{errors.phone.message}</p>}
          </div>
          <div className="space-y-1">
            <Label>Email Address *</Label>
            <Input type="email" {...register("email")} placeholder="lead@example.com" />
            {errors.email && <p className="text-xs text-[#D96C6C]">{errors.email.message}</p>}
          </div>
          <div className="space-y-1">
            <Label>Age</Label>
            <Input type="number" min={14} max={85} {...register("age")} />
          </div>
          <div className="space-y-1">
            <Label>Gender</Label>
            <SelectField
              {...register("gender")}
              options={[
                { label: "Male", value: "Male" },
                { label: "Female", value: "Female" },
                { label: "Other", value: "Other" },
              ]}
            />
          </div>
          <div className="space-y-1">
            <Label>Location / Neighborhood *</Label>
            <Input {...register("location")} placeholder="Indiranagar, Bengaluru" />
            {errors.location && <p className="text-xs text-[#D96C6C]">{errors.location.message}</p>}
          </div>
        </CardContent>
      </Card>

      {/* Enquiry Details */}
      <Card>
        <CardHeader className="border-b border-[#E4EAE5] pb-3">
          <CardTitle className="flex items-center gap-2 text-sm">
            <ClipboardList className="h-4 w-4 text-[#075B55]" />
            Enquiry &amp; Sales Details
          </CardTitle>
          <CardDescription>Plan interest, source attribution &amp; counselor assignment</CardDescription>
        </CardHeader>
        <CardContent className="pt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 text-xs">
          <div className="space-y-1">
            <Label>Branch *</Label>
            <SelectField
              {...register("branchId")}
              options={branches.map((b) => ({ label: `${b.name} (${b.city})`, value: b.id }))}
            />
          </div>
          <div className="space-y-1">
            <Label>Interested Membership Plan *</Label>
            <SelectField
              {...register("interestPlan")}
              onChange={(e) => {
                setValue("interestPlan", e.target.value);
                const found = plans.find((p) => p.name === e.target.value);
                if (found) setValue("estimatedValue", found.priceInr);
              }}
              options={plans.map((p) => ({ label: `${p.name} (₹${p.priceInr.toLocaleString("en-IN")})`, value: p.name }))}
            />
          </div>
          <div className="space-y-1">
            <Label>Fitness Goal *</Label>
            <SelectField
              {...register("fitnessGoal")}
              options={["Fat Loss", "Muscle Gain", "Strength & Conditioning", "General Fitness", "Mobility"].map(
                (g) => ({ label: g, value: g })
              )}
            />
          </div>
          <div className="space-y-1">
            <Label>Preferred Joining Date</Label>
            <Input type="date" {...register("preferredJoiningDate")} />
          </div>
          <div className="space-y-1">
            <Label>Preferred Contact Method</Label>
            <SelectField
              {...register("preferredContactMethod")}
              options={["Phone Call", "WhatsApp", "Email", "In-person"].map((m) => ({ label: m, value: m }))}
            />
          </div>
          <div className="space-y-1">
            <Label>Lead Source *</Label>
            <SelectField
              {...register("source")}
              options={LEAD_SOURCES.map((s) => ({ label: s, value: s }))}
            />
          </div>
          <div className="space-y-1">
            <Label>Assigned Sales Staff *</Label>
            <SelectField
              {...register("assignedTo")}
              options={staffNames.map((s) => ({ label: s, value: s }))}
            />
          </div>
          <div className="space-y-1">
            <Label>Budget Range</Label>
            <SelectField
              {...register("budgetRange")}
              options={[
                "₹1,000 – ₹2,500",
                "₹2,500 – ₹5,000",
                "₹5,000 – ₹8,000",
                "₹8,000 – ₹12,000",
                "₹12,000 – ₹18,000",
                "₹15,000 – ₹25,000",
              ].map((b) => ({ label: b, value: b }))}
            />
          </div>
          <div className="space-y-1">
            <Label>Estimated Value (₹)</Label>
            <Input type="number" min={500} {...register("estimatedValue")} />
          </div>
          <div className="space-y-1 sm:col-span-2 lg:col-span-3">
            <Label>Additional Notes</Label>
            <Textarea {...register("notes")} rows={2} placeholder="Preferred workout slot, corporate tie-up, trial preferences..." />
          </div>
        </CardContent>
      </Card>

      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
        <Button type="submit">{submitLabel}</Button>
      </div>
    </form>
  );
}
