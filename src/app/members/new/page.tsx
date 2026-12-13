"use client";

import React, { useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { MemberForm } from "@/components/members/member-form";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { toast } from "sonner";

export default function NewMemberPage() {
  const router = useRouter();
  const { activeGym, activeGymId, gymBranches, getBranchName } = useTenantContext();
  const members = useGymStore((s) => s.members);
  const plans = useGymStore((s) => s.plans);
  const trainers = useGymStore((s) => s.trainers);
  const addMember = useGymStore((s) => s.addMember);
  const recordPayment = useGymStore((s) => s.recordPayment);
  const createInvoice = useGymStore((s) => s.createInvoice);

  const gymPlans = useMemo(() => plans.filter((p) => p.gymId === activeGymId), [plans, activeGymId]);
  const gymTrainers = useMemo(() => trainers.filter((t) => t.gymId === activeGymId), [trainers, activeGymId]);

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <Link
          href="/members"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#84918D] hover:text-[#202C2B]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Members
        </Link>
      </div>

      <PageHeader
        title="Add New Member"
        description="Complete personal, membership, and coaching onboarding details."
      />

      <MemberForm
        plans={gymPlans}
        trainers={gymTrainers}
        branches={gymBranches}
        submitLabel="Register Member"
        onCancel={() => router.push("/members")}
        onSubmitValues={(values) => {
          const cleanPhone = values.phone.replace(/\s+/g, "");
          const duplicate = members.find(
            (m) =>
              m.phone.replace(/\s+/g, "") === cleanPhone ||
              m.email.toLowerCase() === values.email.toLowerCase()
          );
          if (duplicate) {
            toast.error(
              `Duplicate member blocked: ${duplicate.fullName} (${duplicate.memberCode}) already uses this phone or email.`
            );
            return;
          }

          const branch = gymBranches.find((b) => b.id === values.branchId);
          const pendingDue =
            values.paymentStatus === "Paid"
              ? 0
              : values.paymentStatus === "Partial"
                ? Math.round(values.finalAmount * 0.4)
                : values.finalAmount;
          const paidNow = values.finalAmount - pendingDue;

          const created = addMember({
            gymId: activeGymId,
            branchId: values.branchId,
            fullName: values.fullName,
            avatarUrl: values.avatarUrl,
            email: values.email,
            phone: values.phone,
            gender: values.gender,
            dateOfBirth: values.dateOfBirth,
            city: branch?.city ?? "Bengaluru",
            address: values.address,
            emergencyContact: values.emergencyContact,
            goal: values.goal,
            medicalNotes: values.medicalNotes,
            source: values.source,
            status: "Active",
            currentPlanId: values.currentPlanId,
            currentPlanName: values.planName,
            planStartDate: values.planStartDate,
            planEndDate: values.planEndDate,
            discountInr: values.discountInr,
            paymentStatus: values.paymentStatus,
            assignedTrainerId: values.assignedTrainerId || undefined,
            joinDate: values.planStartDate,
            lastVisitDate: values.planStartDate,
            visitsThisMonth: 1,
            pendingDue,
            totalPaid: paidNow,
            renewalProbability: 88,
            churnRisk: "Low",
            activities: [
              {
                id: `act-${Date.now()}`,
                type: "Membership",
                title: "New Member Registered",
                description: `Enrolled on ${values.planName} (${values.paymentStatus}) at ${getBranchName(values.branchId)}.`,
                actor: "Owner / Desk",
                timestamp: "Just now",
              },
            ],
            notes: values.notes,
          });

          if (paidNow > 0) {
            recordPayment({
              gymId: activeGymId,
              branchId: values.branchId,
              memberId: created.id,
              memberName: values.fullName,
              planName: values.planName,
              amount: paidNow,
              gstAmount: Math.round((paidNow * 18) / 118),
              method: "UPI",
              status: pendingDue > 0 ? "Partially Paid" : "Paid",
              date: values.planStartDate,
              referenceId: `UPI-${Date.now().toString().slice(-6)}`,
            });
          }

          if (values.finalAmount > 0) {
            const subtotal = Math.round(values.finalAmount / 1.18);
            const gst = values.finalAmount - subtotal;
            createInvoice({
              gymId: activeGymId,
              branchId: values.branchId,
              memberId: created.id,
              memberName: values.fullName,
              memberPhone: values.phone,
              planName: values.planName,
              subtotal,
              discount: values.discountInr,
              cgst: Math.round(gst / 2),
              sgst: gst - Math.round(gst / 2),
              total: values.finalAmount,
              amountPaid: paidNow,
              balanceDue: pendingDue,
              paymentMethod: paidNow > 0 ? "UPI" : "Pending",
              issueDate: values.planStartDate,
              dueDate: pendingDue > 0 ? "2026-12-25" : values.planStartDate,
              status: pendingDue === 0 ? "Paid" : paidNow > 0 ? "Partially Paid" : "Pending",
              gstin: activeGym?.gstin ?? "29AABCI4821M1Z5",
            });
          }

          toast.success(`Registered ${values.fullName} (${created.memberCode}) successfully!`);
          router.push("/members");
        }}
      />
    </div>
  );
}
