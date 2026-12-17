"use client";

import React, { useState } from "react";
import { Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SelectField } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { MemberForm } from "./member-form";
import { useGymStore } from "@/store/useGymStore";
import { membersService } from "@/services/members.service";
import { membershipsService } from "@/services/memberships.service";
import { trainersService } from "@/services/trainers.service";
import {
  Branch,
  Member,
  MembershipPlan,
  MemberStatus,
  Trainer,
} from "@/types/gym";
import { formatINR } from "@/lib/format";
import { toast } from "sonner";

export type MemberDialogKind =
  | null
  | "edit"
  | "renew"
  | "freeze"
  | "transfer"
  | "trainer"
  | "status"
  | "delete";

export function MemberActionDialogs({
  member,
  dialogKind,
  onClose,
  plans,
  trainers,
  branches,
  onDeleted,
}: {
  member: Member | null;
  dialogKind: MemberDialogKind;
  onClose: () => void;
  plans: MembershipPlan[];
  trainers: Trainer[];
  branches: Branch[];
  onDeleted?: () => void;
}) {
  const deleteMember = useGymStore((s) => s.deleteMember);
  const hydrateFromBackend = useGymStore((s) => s.hydrateFromBackend);

  const [isSavingMembership, setIsSavingMembership] = useState(false);
  const [isSavingTrainer, setIsSavingTrainer] = useState(false);
  const [isSavingStatus, setIsSavingStatus] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [renewPlanId, setRenewPlanId] = useState(member?.currentPlanId ?? plans[0]?.id ?? "");
  const [freezeDays, setFreezeDays] = useState(14);
  const [transferBranchId, setTransferBranchId] = useState(branches[0]?.id ?? "");
  const [trainerId, setTrainerId] = useState(member?.assignedTrainerId ?? "");
  const [statusVal, setStatusVal] = useState<MemberStatus>(member?.status ?? "Active");

  const handleSaveTrainer = async () => {
    if (!member || trainerId === (member.assignedTrainerId ?? "")) {
      onClose();
      return;
    }

    setIsSavingTrainer(true);
    try {
      if (trainerId) {
        await trainersService.assignMember(trainerId, { memberId: member.id });
      } else if (member.assignedTrainerId) {
        await trainersService.removeMember(member.assignedTrainerId, member.id);
      }
      await hydrateFromBackend();
      const trainer = trainers.find((item) => item.id === trainerId);
      toast.success(
        trainer ? `Assigned Coach ${trainer.name} to ${member.fullName}` : `Removed trainer from ${member.fullName}`
      );
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update trainer assignment.");
    } finally {
      setIsSavingTrainer(false);
    }
  };

  const handleRenewMembership = async () => {
    if (!member) return;
    const membership = member.membershipHistory.find((item) => item.status === "Active")
      ?? member.membershipHistory[0];
    if (!renewPlanId) {
      toast.error("Select a membership plan before renewing.");
      return;
    }

    setIsSavingMembership(true);
    try {
      const startDate = new Date().toISOString();
      const payload = {
        membershipPlanId: renewPlanId,
        startDate,
        paymentStatus: "PENDING" as const,
        notes: "Renewed from member management",
        idempotencyKey: `member-renewal-${crypto.randomUUID()}`,
      };
      if (membership) {
        await membershipsService.renew(membership.id, payload);
      } else {
        await membershipsService.assign({
          memberId: member.id,
          branchId: member.branchId,
          ...payload,
        });
      }
      await hydrateFromBackend();
      toast.success(`Renewal created for ${member.fullName}; payment is pending.`);
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not renew membership.");
    } finally {
      setIsSavingMembership(false);
    }
  };

  const handleFreezeMembership = async () => {
    if (!member) return;
    const membership = member.membershipHistory.find((item) => item.status === "Active");
    if (!membership) {
      toast.error("No active membership was found to freeze.");
      return;
    }
    const start = new Date();
    const end = new Date(start);
    end.setDate(end.getDate() + freezeDays);

    setIsSavingMembership(true);
    try {
      await membershipsService.freeze(membership.id, {
        startDate: start.toISOString(),
        endDate: end.toISOString(),
        reason: `Member requested a ${freezeDays}-day freeze`,
      });
      await hydrateFromBackend();
      toast.success(`Froze ${member.fullName}'s membership for ${freezeDays} days`);
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not freeze membership.");
    } finally {
      setIsSavingMembership(false);
    }
  };

  const handleTransferMembership = async () => {
    if (!member) return;
    const membership = member.membershipHistory.find((item) => item.status === "Active");
    if (!membership) {
      toast.error("No active membership was found to transfer.");
      return;
    }
    const destinationBranchId = transferBranchId || member.branchId;
    if (destinationBranchId === member.branchId) {
      toast.error("Select a different destination branch.");
      return;
    }

    setIsSavingMembership(true);
    try {
      await membershipsService.transfer(membership.id, {
        destinationBranchId,
        transferDate: new Date().toISOString(),
        reason: "Transferred from member management",
      });
      await hydrateFromBackend();
      toast.success(`Transferred ${member.fullName} to the selected branch`);
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not transfer membership.");
    } finally {
      setIsSavingMembership(false);
    }
  };

  const handleSaveStatus = async () => {
    if (!member) return;
    const statusMap: Record<MemberStatus, string> = {
      Active: "ACTIVE",
      "Expiring Soon": "EXPIRING_SOON",
      Frozen: "FROZEN",
      Expired: "EXPIRED",
      Suspended: "SUSPENDED",
    };
    setIsSavingStatus(true);
    try {
      await membersService.update(member.id, { status: statusMap[statusVal] });
      await hydrateFromBackend();
      toast.success(`Updated status to ${statusVal}`);
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update member status.");
    } finally {
      setIsSavingStatus(false);
    }
  };

  const handleDeleteMember = async () => {
    if (!member) return;
    setIsDeleting(true);
    try {
      await membersService.archive(member.id);
      deleteMember(member.id);
      toast.success(`Archived ${member.fullName}`);
      onClose();
      onDeleted?.();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not archive member.");
    } finally {
      setIsDeleting(false);
    }
  };

  if (!member || !dialogKind) return null;

  return (
    <>
      {/* Edit Member Modal */}
      <Dialog open={dialogKind === "edit"} onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle>Edit Member — {member.fullName}</DialogTitle>
            <DialogDescription className="font-mono">{member.memberCode}</DialogDescription>
          </DialogHeader>
          <MemberForm
            initialMember={member}
            plans={plans}
            trainers={trainers}
            branches={branches}
            submitLabel="Save Member Changes"
            onCancel={onClose}
            onSubmitValues={async (values) => {
              const sourceMap = {
                "Walk-in": "WALK_IN",
                "Instagram Ads": "INSTAGRAM",
                Referral: "REFERRAL",
                "Google Maps": "GOOGLE",
                "WhatsApp Bot": "WHATSAPP",
                Corporate: "OTHER",
              } as const;
              try {
                await membersService.update(member.id, {
                  fullName: values.fullName,
                  avatarUrl: values.avatarUrl ?? null,
                  dateOfBirth: values.dateOfBirth,
                  gender: values.gender.toUpperCase(),
                  phone: values.phone,
                  email: values.email,
                  address: values.address,
                  emergencyContactPhone: values.emergencyContact,
                  branchId: values.branchId,
                  fitnessGoal: values.goal,
                  assignedTrainerId: values.assignedTrainerId || null,
                  source: sourceMap[values.source],
                  notes: values.notes,
                  ...(values.medicalNotes !== (member.medicalNotes ?? "")
                    ? { medicalNotes: values.medicalNotes }
                    : {}),
                });
                const planChanged = values.currentPlanId !== member.currentPlanId;
                if (planChanged) {
                  await membershipsService.assign({
                    memberId: member.id,
                    membershipPlanId: values.currentPlanId,
                    branchId: values.branchId,
                    startDate: values.planStartDate,
                    discountInr: values.discountInr,
                    paymentStatus: "PENDING",
                    notes: "Membership plan changed from member profile",
                    idempotencyKey: `member-plan-change-${crypto.randomUUID()}`,
                  });
                }
                await hydrateFromBackend();
                toast.success(
                  planChanged
                    ? `Updated ${values.fullName}'s profile; the new membership is pending payment.`
                    : `Updated ${values.fullName}'s profile`
                );
                onClose();
              } catch (error) {
                toast.error(error instanceof Error ? error.message : "Could not save member changes.");
              }
            }}
          />
        </DialogContent>
      </Dialog>

      {/* Renew Membership Modal */}
      <Dialog open={dialogKind === "renew"} onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Renew Membership</DialogTitle>
            <DialogDescription>
              Renew {member.fullName}&apos;s membership. The renewal is recorded as pending payment.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>Select Renewal Plan</Label>
              <SelectField
                value={renewPlanId || member.currentPlanId}
                onChange={(e) => setRenewPlanId(e.target.value)}
                options={plans.map((p) => ({
                  label: `${p.name} (${formatINR(p.priceInr)})`,
                  value: p.id,
                }))}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={onClose}>Cancel</Button>
              <Button onClick={() => void handleRenewMembership()} disabled={isSavingMembership}>
                {isSavingMembership ? "Saving..." : "Renew (Payment Pending)"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Freeze Membership Modal */}
      <Dialog open={dialogKind === "freeze"} onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Freeze Membership</DialogTitle>
            <DialogDescription>
              Pause {member.fullName}&apos;s access and extend expiry date by freeze days.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>Freeze Duration (Days)</Label>
              <Input
                type="number"
                min={1}
                max={90}
                value={freezeDays}
                onChange={(e) => setFreezeDays(Number(e.target.value))}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={onClose}>Cancel</Button>
              <Button onClick={() => void handleFreezeMembership()} disabled={isSavingMembership}>
                {isSavingMembership ? "Saving..." : "Confirm Freeze"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Transfer Membership Modal */}
      <Dialog open={dialogKind === "transfer"} onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Transfer Home Branch</DialogTitle>
            <DialogDescription>
              Transfer {member.fullName}&apos;s active membership to another branch.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>Destination Branch</Label>
              <SelectField
                value={transferBranchId || member.branchId}
                onChange={(e) => setTransferBranchId(e.target.value)}
                options={branches.map((b) => ({ label: `${b.name} (${b.city})`, value: b.id }))}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={onClose}>Cancel</Button>
              <Button onClick={() => void handleTransferMembership()} disabled={isSavingMembership}>
                {isSavingMembership ? "Saving..." : "Confirm Transfer"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Change Assigned Trainer Modal */}
      <Dialog open={dialogKind === "trainer"} onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Change Assigned Trainer</DialogTitle>
            <DialogDescription>Assign or reassign a coach for {member.fullName}.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>Select Trainer</Label>
              <SelectField
                value={trainerId}
                onChange={(e) => setTrainerId(e.target.value)}
                options={[
                  { label: "Unassigned", value: "" },
                  ...trainers.map((t) => ({ label: `${t.name} (${t.specialty})`, value: t.id })),
                ]}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={onClose}>Cancel</Button>
              <Button onClick={() => void handleSaveTrainer()} disabled={isSavingTrainer}>
                {isSavingTrainer ? "Saving..." : "Save Trainer"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Update Member Status Modal */}
      <Dialog open={dialogKind === "status"} onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Update Member Status</DialogTitle>
            <DialogDescription>Set membership access status for {member.fullName}.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>Member Status</Label>
              <SelectField
                value={statusVal}
                onChange={(e) => setStatusVal(e.target.value as MemberStatus)}
                options={["Active", "Expiring Soon", "Frozen", "Expired", "Suspended"].map((s) => ({
                  label: s,
                  value: s,
                }))}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={onClose}>Cancel</Button>
              <Button onClick={() => void handleSaveStatus()} disabled={isSavingStatus}>
                {isSavingStatus ? "Saving..." : "Update Status"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <Dialog open={dialogKind === "delete"} onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete Member?</DialogTitle>
            <DialogDescription>
              Are you sure you want to archive <strong>{member.fullName}</strong> ({member.memberCode})?
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose}>Cancel</Button>
            <Button
              variant="destructive"
              onClick={() => void handleDeleteMember()}
              disabled={isDeleting}
            >
              {isDeleting ? "Saving..." : "Archive Member"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function BulkWhatsAppDialog({
  open,
  onOpenChange,
  selectedCount,
  onSend,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  selectedCount: number;
  onSend: (message: string) => void;
}) {
  const [message, setMessage] = useState(
    "Hi {{name}}, quick update from IronPeak Athletics! Book your complimentary InBody check-in this week at reception."
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Simulate Bulk WhatsApp Message</DialogTitle>
          <DialogDescription>
            Sending to {selectedCount} selected member{selectedCount > 1 ? "s" : ""}. Use {"{{name}}"} for personalization.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <Textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={4} />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button
              onClick={() => {
                onSend(message);
                onOpenChange(false);
              }}
            >
              <Send className="h-3.5 w-3.5" />
              Dispatch to {selectedCount}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
