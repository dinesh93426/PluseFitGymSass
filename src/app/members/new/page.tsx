"use client";

import React, { useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { MemberForm } from "@/components/members/member-form";
import { useGymStore } from "@/store/useGymStore";
import { useAuthStore } from "@/store/useAuthStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { membersService } from "@/services/members.service";
import { membershipsService } from "@/services/memberships.service";
import { paymentsService } from "@/services/payments.service";
import { biometricsService } from "@/services/biometrics.service";
import { toast } from "sonner";

const memberSourceMap = {
  "Walk-in": "WALK_IN",
  "Instagram Ads": "INSTAGRAM",
  Referral: "REFERRAL",
  "Google Maps": "GOOGLE",
  "WhatsApp Bot": "WHATSAPP",
  Corporate: "OTHER",
} as const;

export default function NewMemberPage() {
  const router = useRouter();
  const { activeGymId, gymBranches } = useTenantContext();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const members = useGymStore((s) => s.members);
  const plans = useGymStore((s) => s.plans);
  const trainers = useGymStore((s) => s.trainers);
  const hydrateFromBackend = useGymStore((s) => s.hydrateFromBackend);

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
        onSubmitValues={async (values) => {
          if (!isAuthenticated) {
            toast.error("Sign in to register members and record payments in live data.");
            return;
          }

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

          const selectedPlan = gymPlans.find((plan) => plan.id === values.currentPlanId);
          if (!selectedPlan) {
            toast.error("The selected membership plan is unavailable. Refresh and try again.");
            return;
          }

          let memberCreated = false;
          try {
            const member = await membersService.create({
              branchId: values.branchId,
              fullName: values.fullName,
              avatarUrl: values.avatarUrl || undefined,
              phone: values.phone,
              email: values.email,
              gender: values.gender.toUpperCase(),
              dateOfBirth: values.dateOfBirth,
              address: values.address,
              emergencyContactPhone: values.emergencyContact,
              assignedTrainerId: values.assignedTrainerId || undefined,
              source: memberSourceMap[values.source],
              fitnessGoal: values.goal,
              medicalNotes: values.medicalNotes,
              notes: values.notes,
              joinDate: values.planStartDate,
            });
            if (typeof member.id !== "string") {
              throw new Error("Member was created, but the server did not return its ID.");
            }
            memberCreated = true;

            if (values.biometricDraft?.consentGiven) {
              await biometricsService.recordConsent(member.id, {
                consentGiven: true,
                consentText: values.biometricDraft.consentText,
              });
              for (const fp of values.biometricDraft.fingerprints) {
                await biometricsService.enrollFingerprint({
                  memberId: member.id,
                  branchId: values.branchId,
                  deviceId: fp.deviceId,
                  fingerIndex: fp.fingerIndex,
                  fingerLabel: fp.fingerLabel,
                  biometricReference: fp.biometricReference,
                  sdkProvider: fp.sdkProvider,
                  qualityScore: fp.qualityScore,
                  consentGiven: true,
                  consentText: values.biometricDraft.consentText,
                  isSimulated: fp.isSimulated,
                });
              }
              if (values.biometricDraft.face) {
                await biometricsService.enrollFace({
                  memberId: member.id,
                  branchId: values.branchId,
                  deviceId: values.biometricDraft.face.deviceId,
                  descriptor: values.biometricDraft.face.descriptor,
                  sdkProvider: values.biometricDraft.face.sdkProvider,
                  qualityScore: values.biometricDraft.face.qualityScore,
                  livenessScore: values.biometricDraft.face.livenessScore,
                  livenessVerified: values.biometricDraft.face.livenessVerified,
                  lightingOk: values.biometricDraft.face.lightingOk,
                  faceCentered: values.biometricDraft.face.faceCentered,
                  consentGiven: true,
                  consentText: values.biometricDraft.consentText,
                  isSimulated: values.biometricDraft.face.isSimulated,
                });
              }
            }

            const status =
              values.paymentStatus === "Paid"
                ? "PAID"
                : values.paymentStatus === "Partial"
                  ? "PARTIALLY_PAID"
                  : "PENDING";
            const membership = await membershipsService.assign({
              memberId: member.id,
              branchId: values.branchId,
              membershipPlanId: values.currentPlanId,
              startDate: values.planStartDate,
              discountInr: values.discountInr,
              paymentStatus: status,
              notes: values.notes,
              idempotencyKey: `member-enrollment-${crypto.randomUUID()}`,
            });
            if (typeof membership.id !== "string") {
              throw new Error("Membership was assigned, but the server did not return its ID.");
            }

            const issueDate = new Date();
            const dueDate = new Date(issueDate);
            dueDate.setDate(dueDate.getDate() + 7);
            const invoice = await paymentsService.createInvoice({
              memberId: member.id,
              branchId: values.branchId,
              membershipId: membership.id,
              issueDate: issueDate.toISOString(),
              dueDate: dueDate.toISOString(),
              issueImmediately: true,
              items: [
                {
                  description: `${values.planName} membership`,
                  membershipPlanId: values.currentPlanId,
                  quantity: 1,
                  unitPriceInr:
                    Number(membership.basePriceInr) + Number(membership.registrationFeeInr),
                  discountInr: Number(membership.discountInr),
                  taxRatePct: selectedPlan.gstPct,
                  taxMode: "EXCLUSIVE",
                },
              ],
            });
            if (typeof invoice.id !== "string") {
              throw new Error("Invoice was created, but the server did not return its ID.");
            }

            const invoiceTotal = Number(invoice.totalInr);
            const paidNow =
              values.paymentStatus === "Paid"
                ? invoiceTotal
                : values.paymentStatus === "Partial"
                  ? values.amountPaidNow ?? 0
                  : 0;
            if (values.paymentStatus === "Partial" && paidNow >= invoiceTotal) {
              throw new Error(
                "The amount entered must be less than the server-calculated invoice total. Review the plan price and try again."
              );
            }

            if (paidNow > 0) {
              const methodMap = {
                UPI: "UPI",
                Cash: "CASH",
                "Credit/Debit Card": "CARD",
                "Bank Transfer": "BANK_TRANSFER",
              } as const;
              await paymentsService.createPayment({
                memberId: member.id,
                branchId: values.branchId,
                membershipId: membership.id,
                invoiceId: invoice.id,
                allocations: [{ invoiceId: invoice.id, amountInr: paidNow }],
                amountInr: paidNow,
                method: methodMap[values.paymentMethod],
                status: "SUCCESS",
                idempotencyKey: `member-payment-${crypto.randomUUID()}`,
              });
            }

            await hydrateFromBackend();
            toast.success(`Registered ${values.fullName} (${member.memberCode}) successfully.`);
            router.push("/members");
          } catch (error) {
            const message = error instanceof Error ? error.message : "Member registration failed.";
            toast.error(
              memberCreated
                ? `Member was saved, but membership or billing setup did not finish: ${message}`
                : message
            );
          }
        }}
      />
    </div>
  );
}
