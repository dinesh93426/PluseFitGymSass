"use client";

import React, { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SelectField } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useGymStore } from "@/store/useGymStore";
import { Branch, Member, MembershipPlan } from "@/types/gym";
import { formatDate, getLocalYmd } from "@/lib/format";
import { toast } from "sonner";

export function FreezeMembershipDialog({
  open,
  onOpenChange,
  member,
  plan,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  member: Member | null;
  plan?: MembershipPlan;
}) {
  const freezeMembershipWithDates = useGymStore((s) => s.freezeMembershipWithDates);
  const [startDate, setStartDate] = useState(() => getLocalYmd(1));
  const [endDate, setEndDate] = useState(() => getLocalYmd(11));
  const [reason, setReason] = useState("Outstation travel");

  const freezeDays = useMemo(() => {
    const s = new Date(startDate);
    const e = new Date(endDate);
    if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime()) || e <= s) return 0;
    return Math.ceil((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24));
  }, [startDate, endDate]);

  const revisedExpiry = useMemo(() => {
    if (!member || freezeDays <= 0) return member?.planEndDate ?? "—";
    const d = new Date(member.planEndDate);
    d.setDate(d.getDate() + freezeDays);
    return d.toISOString().slice(0, 10);
  }, [member, freezeDays]);

  if (!member) return null;
  const maxFreeze = plan?.freezeLimitDays ?? 30;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Freeze Membership — {member.fullName}</DialogTitle>
          <DialogDescription>
            {member.currentPlanName} · Plan freeze allowance: {maxFreeze} days
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Freeze Start Date</Label>
              <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Freeze End Date</Label>
              <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
            </div>
          </div>

          <div className="space-y-1">
            <Label>Reason for Freeze</Label>
            <Textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Medical rest, work travel, exam leave..."
              rows={2}
            />
          </div>

          <div className="rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-3 space-y-1">
            <div className="flex justify-between">
              <span className="text-[#84918D]">Freeze Duration:</span>
              <span className="font-semibold text-[#202C2B] tabular-nums">{freezeDays} days</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#84918D]">Current Expiry:</span>
              <span className="font-mono">{formatDate(member.planEndDate)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#84918D]">Revised Expiry (Auto):</span>
              <span className="font-mono font-bold text-[#075B55]">{formatDate(revisedExpiry)}</span>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button
              onClick={() => {
                if (!reason.trim()) {
                  toast.error("Please enter a freeze reason.");
                  return;
                }
                const res = freezeMembershipWithDates(member.id, startDate, endDate, reason);
                if (!res.ok) {
                  toast.error(res.message);
                  return;
                }
                toast.success(res.message);
                onOpenChange(false);
              }}
            >
              Confirm Freeze
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function TransferMembershipDialog({
  open,
  onOpenChange,
  member,
  branches,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  member: Member | null;
  branches: Branch[];
}) {
  const transferMembershipWithDetails = useGymStore((s) => s.transferMembershipWithDetails);
  const [toBranchId, setToBranchId] = useState(
    branches.find((b) => b.id !== member?.branchId)?.id ?? branches[0]?.id ?? ""
  );
  const [transferDate, setTransferDate] = useState(() => getLocalYmd());
  const [reason, setReason] = useState("Residential / workplace relocation");

  if (!member) return null;

  const destinationOptions = branches.filter((b) => b.id !== member.branchId);
  const effectiveTarget = destinationOptions.some((b) => b.id === toBranchId)
    ? toBranchId
    : destinationOptions[0]?.id ?? member.branchId;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Transfer Membership Branch</DialogTitle>
          <DialogDescription>
            Move {member.fullName} ({member.currentPlanName}) to another branch.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 text-xs">
          <div className="space-y-1">
            <Label>Destination Branch</Label>
            <SelectField
              value={effectiveTarget}
              onChange={(e) => setToBranchId(e.target.value)}
              options={
                destinationOptions.length > 0
                  ? destinationOptions.map((b) => ({ label: `${b.name} (${b.city})`, value: b.id }))
                  : branches.map((b) => ({ label: `${b.name} (${b.city})`, value: b.id }))
              }
            />
          </div>

          <div className="space-y-1">
            <Label>Transfer Effective Date</Label>
            <Input type="date" value={transferDate} onChange={(e) => setTransferDate(e.target.value)} />
          </div>

          <div className="space-y-1">
            <Label>Transfer Reason</Label>
            <Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button
              onClick={() => {
                if (!reason.trim()) {
                  toast.error("Please enter a transfer reason.");
                  return;
                }
                transferMembershipWithDetails(member.id, effectiveTarget, transferDate, reason);
                toast.success(`Transferred ${member.fullName} to new branch`);
                onOpenChange(false);
              }}
            >
              Confirm Transfer
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
