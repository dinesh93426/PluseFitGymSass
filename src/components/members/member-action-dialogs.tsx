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
import {
  Branch,
  Member,
  MembershipPlan,
  MemberStatus,
  PaymentTransaction,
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
  const updateMember = useGymStore((s) => s.updateMember);
  const deleteMember = useGymStore((s) => s.deleteMember);
  const renewMemberPlan = useGymStore((s) => s.renewMemberPlan);
  const freezeMember = useGymStore((s) => s.freezeMember);
  const transferMemberBranch = useGymStore((s) => s.transferMemberBranch);
  const updateMemberStatus = useGymStore((s) => s.updateMemberStatus);
  const addMemberNote = useGymStore((s) => s.addMemberNote);

  const [renewPlanId, setRenewPlanId] = useState(member?.currentPlanId ?? plans[0]?.id ?? "");
  const [renewMethod, setRenewMethod] = useState<PaymentTransaction["method"]>("UPI");
  const [freezeDays, setFreezeDays] = useState(14);
  const [transferBranchId, setTransferBranchId] = useState(branches[0]?.id ?? "");
  const [trainerId, setTrainerId] = useState(member?.assignedTrainerId ?? "");
  const [statusVal, setStatusVal] = useState<MemberStatus>(member?.status ?? "Active");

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
            onSubmitValues={(values) => {
              updateMember(member.id, {
                fullName: values.fullName,
                avatarUrl: values.avatarUrl,
                dateOfBirth: values.dateOfBirth,
                gender: values.gender,
                phone: values.phone,
                email: values.email,
                address: values.address,
                emergencyContact: values.emergencyContact,
                branchId: values.branchId,
                currentPlanId: values.currentPlanId,
                currentPlanName: values.planName,
                planStartDate: values.planStartDate,
                planEndDate: values.planEndDate,
                discountInr: values.discountInr,
                paymentStatus: values.paymentStatus,
                goal: values.goal,
                medicalNotes: values.medicalNotes,
                assignedTrainerId: values.assignedTrainerId || undefined,
                source: values.source,
                notes: values.notes,
              });
              addMemberNote(member.id, "Profile Updated", "Updated personal/membership details.", "Note");
              toast.success(`Updated ${values.fullName}'s profile`);
              onClose();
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
              Collect renewal payment and reactivate {member.fullName} ({member.memberCode}).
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
            <div className="space-y-1.5">
              <Label>Payment Method</Label>
              <SelectField
                value={renewMethod}
                onChange={(e) => setRenewMethod(e.target.value as PaymentTransaction["method"])}
                options={["UPI", "Razorpay", "Credit/Debit Card", "Cash", "Bank Transfer"].map((m) => ({
                  label: m,
                  value: m,
                }))}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={onClose}>Cancel</Button>
              <Button
                onClick={() => {
                  renewMemberPlan(member.id, renewPlanId || member.currentPlanId, renewMethod);
                  toast.success(`Renewed ${member.fullName}'s membership via ${renewMethod}`);
                  onClose();
                }}
              >
                Collect &amp; Renew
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
              <Button
                onClick={() => {
                  freezeMember(member.id, freezeDays);
                  toast.success(`Froze ${member.fullName}'s plan for ${freezeDays} days`);
                  onClose();
                }}
              >
                Confirm Freeze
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
              <Button
                onClick={() => {
                  transferMemberBranch(member.id, transferBranchId || member.branchId);
                  toast.success(`Transferred ${member.fullName} to new branch`);
                  onClose();
                }}
              >
                Confirm Transfer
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
              <Button
                onClick={() => {
                  const tr = trainers.find((t) => t.id === trainerId);
                  updateMember(member.id, { assignedTrainerId: trainerId || undefined });
                  addMemberNote(
                    member.id,
                    "Trainer Updated",
                    tr ? `Assigned Coach ${tr.name}.` : "Removed trainer assignment.",
                    "Note"
                  );
                  toast.success(
                    tr ? `Assigned Coach ${tr.name} to ${member.fullName}` : "Removed trainer assignment"
                  );
                  onClose();
                }}
              >
                Save Trainer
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
              <Button
                onClick={() => {
                  updateMemberStatus(member.id, statusVal);
                  addMemberNote(member.id, "Status Changed", `Status updated to ${statusVal}.`, "Membership");
                  toast.success(`Updated status to ${statusVal}`);
                  onClose();
                }}
              >
                Update Status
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
              Are you sure you want to remove <strong>{member.fullName}</strong> ({member.memberCode})? This removes the record from local state.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose}>Cancel</Button>
            <Button
              variant="destructive"
              onClick={() => {
                deleteMember(member.id);
                toast.success(`Deleted ${member.fullName}`);
                onClose();
                onDeleted?.();
              }}
            >
              Delete Member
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
