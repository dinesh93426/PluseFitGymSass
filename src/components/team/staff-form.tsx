"use client";

import React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Briefcase, IndianRupee, ShieldAlert, User } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { SelectField } from "@/components/ui/select";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { mapStaff } from "@/lib/backend-mappers";
import { staffService } from "@/services/staff.service";
import { StaffMember } from "@/types/gym";
import { toast } from "sonner";

const staffSchema = z.object({
  fullName: z.string().min(2, "Full name is required"),
  avatarUrl: z.string().optional(),
  dateOfBirth: z.string().min(1, "Date of birth is required"),
  gender: z.enum(["Male", "Female", "Other"]),
  phone: z.string().min(10, "Valid Indian phone number required"),
  email: z.string().email("Valid email address required"),
  address: z.string().min(4, "Address is required"),
  emergencyContact: z.string().min(10, "Emergency contact required"),
  employeeCode: z.string().min(3, "Employee ID is required"),
  role: z.enum([
    "Branch Manager",
    "Front Desk Executive",
    "Sales Consultant",
    "Housekeeping Lead",
    "Nutritionist",
  ]),
  department: z.enum(["Operations", "Front Desk", "Sales & CRM", "Nutrition", "Housekeeping", "Training"]),
  joinDate: z.string().min(1, "Joining date is required"),
  employmentType: z.enum(["Full-time", "Part-time", "Contract"]),
  branchId: z.string().min(1, "Assigned branch is required"),
  reportingManager: z.string().min(2, "Reporting manager is required"),
  employmentStatus: z.enum(["Active", "Inactive"]),
  shift: z.enum(["Morning (6 AM - 2 PM)", "Evening (2 PM - 10 PM)", "General (9 AM - 6 PM)"]),
  baseSalary: z.number().min(5000, "Monthly salary must be at least ₹5,000"),
  allowances: z.number().min(0),
  paymentFrequency: z.enum(["Monthly", "Bi-Weekly"]),
  maskedBankAccount: z.string().min(4, "Masked demo reference required (e.g. HDFC •••• 1234)"),
  commissionEligible: z.boolean(),
  salaryNotes: z.string().optional(),
});

type StaffFormValues = z.infer<typeof staffSchema>;

interface StaffFormProps {
  initialStaff?: StaffMember | null;
  onSuccess?: () => void;
  onCancel?: () => void;
}

export function StaffForm({ initialStaff, onSuccess, onCancel }: StaffFormProps) {
  const { activeGymId, gymBranches } = useTenantContext();
  const staff = useGymStore((s) => s.staff);
  const [isSaving, setIsSaving] = React.useState(false);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<StaffFormValues>({
    resolver: zodResolver(staffSchema),
    defaultValues: {
      fullName: initialStaff?.name ?? "",
      avatarUrl: initialStaff?.avatarUrl ?? "",
      dateOfBirth: initialStaff?.dateOfBirth ?? "1995-08-15",
      gender: initialStaff?.gender ?? "Male",
      phone: initialStaff?.phone ?? "+91 98450 ",
      email: initialStaff?.email ?? "",
      address: initialStaff?.address ?? "",
      emergencyContact: initialStaff?.emergencyContact ?? "+91 98450 ",
      employeeCode: initialStaff?.employeeCode ?? `EMP-${1001 + staff.length}`,
      role: initialStaff?.role ?? "Front Desk Executive",
      department: initialStaff?.department ?? "Front Desk",
      joinDate: initialStaff?.joinDate ?? "2026-12-11",
      employmentType: initialStaff?.employmentType ?? "Full-time",
      branchId: initialStaff?.branchId ?? gymBranches[0]?.id ?? "",
      reportingManager: initialStaff?.reportingManager ?? "Rohan Deshmukh",
      employmentStatus: initialStaff?.employmentStatus ?? "Active",
      shift: initialStaff?.shift ?? "General (9 AM - 6 PM)",
      baseSalary: initialStaff?.baseSalary ?? 26000,
      allowances: initialStaff?.allowances ?? 2500,
      paymentFrequency: initialStaff?.paymentFrequency ?? "Monthly",
      maskedBankAccount: initialStaff?.maskedBankAccount ?? "HDFC Bank •••• 4012",
      commissionEligible: initialStaff?.commissionEligible ?? false,
      salaryNotes: initialStaff?.salaryNotes ?? "",
    },
  });

  const onSubmit = async (data: StaffFormValues) => {
    setIsSaving(true);
    try {
      const departmentMap: Record<StaffFormValues["department"], string> = {
        Operations: "OPERATIONS",
        "Front Desk": "FRONT_DESK",
        "Sales & CRM": "SALES_CRM",
        Nutrition: "NUTRITION",
        Housekeeping: "HOUSEKEEPING",
        Training: "TRAINING",
      };
      const employmentTypeMap: Record<StaffFormValues["employmentType"], string> = {
        "Full-time": "FULL_TIME",
        "Part-time": "PART_TIME",
        Contract: "CONTRACT",
      };
      const payload = {
        fullName: data.fullName,
        profileImageUrl: data.avatarUrl || null,
        phone: data.phone,
        email: data.email,
        address: data.address,
        emergencyContactPhone: data.emergencyContact,
        designation: data.role,
        department: departmentMap[data.department],
        employmentType: employmentTypeMap[data.employmentType],
        branchId: data.branchId,
        employmentStatus: data.employmentStatus.toUpperCase(),
        baseSalaryInr: data.baseSalary,
        allowancesInr: data.allowances,
        salaryNotes: data.salaryNotes || null,
        ...(initialStaff ? {} : { employeeCode: data.employeeCode, joinDate: data.joinDate }),
      };
      const record = initialStaff
        ? await staffService.update(initialStaff.id, payload)
        : await staffService.create(payload);
      const savedStaff = mapStaff(record, activeGymId);
      useGymStore.setState((state) => ({
        staff: [savedStaff, ...state.staff.filter((item) => item.id !== savedStaff.id)],
      }));
      toast.success(
        initialStaff
          ? `Updated staff profile for ${data.fullName}`
          : `Added ${data.fullName} to staff directory`
      );
      onSuccess?.();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save the staff profile.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
      {/* Personal Details */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <User className="h-4 w-4 text-[#075B55]" />
            Personal Details
          </CardTitle>
          <CardDescription>Identity, emergency contact, and communication info</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="space-y-1">
            <Label>Full Name *</Label>
            <Input {...register("fullName")} placeholder="e.g., Arjun Deshpande" />
            {errors.fullName && <p className="text-[11px] text-[#D96C6C]">{errors.fullName.message}</p>}
          </div>
          <div className="space-y-1">
            <Label>Profile Photo URL (Optional)</Label>
            <Input {...register("avatarUrl")} placeholder="https://..." />
          </div>
          <div className="space-y-1">
            <Label>Date of Birth * (Demo only)</Label>
            <Input type="date" {...register("dateOfBirth")} />
          </div>
          <div className="space-y-1">
            <Label>Gender (Demo only)</Label>
            <SelectField
              defaultValue={initialStaff?.gender ?? "Male"}
              onChange={(e) => setValue("gender", e.target.value as StaffFormValues["gender"])}
              options={[
                { label: "Male", value: "Male" },
                { label: "Female", value: "Female" },
                { label: "Other", value: "Other" },
              ]}
            />
          </div>
          <div className="space-y-1">
            <Label>Phone Number *</Label>
            <Input {...register("phone")} placeholder="+91 98450 12345" />
            {errors.phone && <p className="text-[11px] text-[#D96C6C]">{errors.phone.message}</p>}
          </div>
          <div className="space-y-1">
            <Label>Email Address *</Label>
            <Input type="email" {...register("email")} placeholder="staff@ironpeak.in" />
            {errors.email && <p className="text-[11px] text-[#D96C6C]">{errors.email.message}</p>}
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label>Residential Address *</Label>
            <Input {...register("address")} placeholder="Indiranagar, Bengaluru" />
            {errors.address && <p className="text-[11px] text-[#D96C6C]">{errors.address.message}</p>}
          </div>
          <div className="space-y-1">
            <Label>Emergency Contact *</Label>
            <Input {...register("emergencyContact")} placeholder="+91 98450 99999" />
            {errors.emergencyContact && (
              <p className="text-[11px] text-[#D96C6C]">{errors.emergencyContact.message}</p>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Employment Details */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Briefcase className="h-4 w-4 text-[#075B55]" />
            Employment Details
          </CardTitle>
          <CardDescription>Employee ID, role, branch roster, and reporting hierarchy</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1">
            <Label>Employee ID *</Label>
            <Input {...register("employeeCode")} disabled={Boolean(initialStaff)} />
          </div>
          <div className="space-y-1">
            <Label>Designation</Label>
            <SelectField
              defaultValue={initialStaff?.role ?? "Front Desk Executive"}
              onChange={(e) => setValue("role", e.target.value as StaffFormValues["role"])}
              options={[
                { label: "Branch Manager", value: "Branch Manager" },
                { label: "Front Desk Executive", value: "Front Desk Executive" },
                { label: "Sales Consultant", value: "Sales Consultant" },
                { label: "Nutritionist", value: "Nutritionist" },
                { label: "Housekeeping Lead", value: "Housekeeping Lead" },
              ]}
            />
          </div>
          <div className="space-y-1">
            <Label>Department</Label>
            <SelectField
              defaultValue={initialStaff?.department ?? "Front Desk"}
              onChange={(e) => setValue("department", e.target.value as StaffFormValues["department"])}
              options={[
                { label: "Operations", value: "Operations" },
                { label: "Front Desk", value: "Front Desk" },
                { label: "Sales & CRM", value: "Sales & CRM" },
                { label: "Nutrition", value: "Nutrition" },
                { label: "Housekeeping", value: "Housekeeping" },
                { label: "Training", value: "Training" },
              ]}
            />
          </div>
          <div className="space-y-1">
            <Label>Joining Date</Label>
            <Input type="date" {...register("joinDate")} />
          </div>
          <div className="space-y-1">
            <Label>Employment Type</Label>
            <SelectField
              defaultValue={initialStaff?.employmentType ?? "Full-time"}
              onChange={(e) => setValue("employmentType", e.target.value as StaffFormValues["employmentType"])}
              options={[
                { label: "Full-time", value: "Full-time" },
                { label: "Part-time", value: "Part-time" },
                { label: "Contract", value: "Contract" },
              ]}
            />
          </div>
          <div className="space-y-1">
            <Label>Assigned Branch</Label>
            <SelectField
              defaultValue={initialStaff?.branchId ?? gymBranches[0]?.id ?? ""}
              onChange={(e) => setValue("branchId", e.target.value)}
              options={gymBranches.map((b) => ({ label: b.name, value: b.id }))}
            />
          </div>
          <div className="space-y-1">
            <Label>Reporting Manager (Demo only)</Label>
            <Input {...register("reportingManager")} />
          </div>
          <div className="space-y-1">
            <Label>Shift (Demo only)</Label>
            <SelectField
              defaultValue={initialStaff?.shift ?? "General (9 AM - 6 PM)"}
              onChange={(e) => setValue("shift", e.target.value as StaffFormValues["shift"])}
              options={[
                { label: "Morning (6 AM - 2 PM)", value: "Morning (6 AM - 2 PM)" },
                { label: "Evening (2 PM - 10 PM)", value: "Evening (2 PM - 10 PM)" },
                { label: "General (9 AM - 6 PM)", value: "General (9 AM - 6 PM)" },
              ]}
            />
          </div>
        </CardContent>
      </Card>

      {/* Salary Details */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <IndianRupee className="h-4 w-4 text-[#075B55]" />
            Salary Details (Demo Payroll Configuration)
          </CardTitle>
          <CardDescription>Monthly compensation & masked demo bank reference only</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center gap-2 rounded-lg border border-[#A8D5C8] bg-[#E8F3EF] px-3 py-2 text-xs text-[#075B55]">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span>
              Frontend prototype notice: Enter masked demo bank details only (e.g., <code>HDFC Bank •••• 4821</code>). Do not enter real banking credentials or IFSC secrets.
            </span>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1">
              <Label>Monthly Base Salary (₹) *</Label>
              <Input type="number" {...register("baseSalary", { valueAsNumber: true })} />
              {errors.baseSalary && (
                <p className="text-[11px] text-[#D96C6C]">{errors.baseSalary.message}</p>
              )}
            </div>
            <div className="space-y-1">
              <Label>Monthly Allowances (₹)</Label>
              <Input type="number" {...register("allowances", { valueAsNumber: true })} />
            </div>
            <div className="space-y-1">
              <Label>Payment Frequency (Demo only)</Label>
              <SelectField
                defaultValue={initialStaff?.paymentFrequency ?? "Monthly"}
                onChange={(e) =>
                  setValue("paymentFrequency", e.target.value as StaffFormValues["paymentFrequency"])
                }
                options={[
                  { label: "Monthly", value: "Monthly" },
                  { label: "Bi-Weekly", value: "Bi-Weekly" },
                ]}
              />
            </div>
            <div className="space-y-1">
              <Label>Masked Demo Bank Ref * (Demo only)</Label>
              <Input {...register("maskedBankAccount")} placeholder="HDFC Bank •••• 4012" />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex items-center gap-2 pt-2">
              <input
                id="comm-eligible"
                type="checkbox"
                {...register("commissionEligible")}
                className="h-4 w-4 accent-[#075B55]"
              />
              <Label htmlFor="comm-eligible">Eligible for Sales / Retention Commission (Demo only)</Label>
            </div>
            <div className="space-y-1">
              <Label>Salary Notes</Label>
              <Textarea rows={2} {...register("salaryNotes")} placeholder="Optional payout notes..." />
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="flex justify-end gap-2">
        {onCancel ? (
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
        ) : null}
        <Button type="submit" disabled={isSaving}>
          {isSaving ? "Saving..." : initialStaff ? "Save Staff Changes" : "Register Staff Member"}
        </Button>
      </div>
    </form>
  );
}
