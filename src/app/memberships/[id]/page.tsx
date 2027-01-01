"use client";

import React, { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  ArrowLeftRight,
  CreditCard,
  PauseCircle,
  PlayCircle,
  RefreshCw,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/shared/status-badge";
import { MembershipBadge } from "@/components/members/membership-badge";
import { getRemainingDays } from "@/components/memberships/membership-stats";
import {
  FreezeMembershipDialog,
  TransferMembershipDialog,
} from "@/components/memberships/freeze-transfer-dialogs";
import { MemberActionDialogs, MemberDialogKind } from "@/components/members/member-action-dialogs";
import { MemberActivityTimeline } from "@/components/members/member-activity-timeline";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { formatDate, formatINR, getInitials } from "@/lib/format";
import { toast } from "sonner";

export default function MembershipDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <div className="h-28 animate-pulse rounded-xl border border-[#E4EAE5] bg-white" />
          <div className="h-64 animate-pulse rounded-xl border border-[#E4EAE5] bg-white" />
        </div>
      }
    >
      <MembershipDetailContent />
    </Suspense>
  );
}

function MembershipDetailContent() {
  const params = useParams<{ id: string }>();
  const { gymBranches, getBranchName } = useTenantContext();

  const members = useGymStore((s) => s.members);
  const plans = useGymStore((s) => s.plans);
  const trainers = useGymStore((s) => s.trainers);
  const payments = useGymStore((s) => s.payments);
  const freezeHistory = useGymStore((s) => s.freezeHistory);
  const transferHistory = useGymStore((s) => s.transferHistory);
  const resumeMembership = useGymStore((s) => s.resumeMembership);
  const addMemberNote = useGymStore((s) => s.addMemberNote);

  const member = useMemo(
    () => members.find((m) => m.id === params.id) ?? null,
    [members, params.id]
  );

  const [freezeOpen, setFreezeOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [dialogKind, setDialogKind] = useState<MemberDialogKind>(null);

  if (!member) {
    return (
      <Card className="p-12 text-center space-y-3">
        <p className="text-base font-semibold text-[#202C2B]">Membership record not found</p>
        <Link href="/memberships">
          <Button>Back to Memberships</Button>
        </Link>
      </Card>
    );
  }

  const msId = `MS-${member.memberCode.split("-")[1] ?? member.memberCode}`;
  const gymPlans = plans.filter((p) => p.gymId === member.gymId);
  const gymTrainers = trainers.filter((t) => t.gymId === member.gymId);
  const activePlan = gymPlans.find((p) => p.id === member.currentPlanId);
  const remDays = getRemainingDays(member.planEndDate);

  const memberPayments = payments.filter(
    (p) => p.memberId === member.id || p.memberName === member.fullName
  );
  const memberFreezes = freezeHistory.filter((f) => f.memberId === member.id);
  const memberTransfers = transferHistory.filter((t) => t.memberId === member.id);

  return (
    <div className="space-y-6">
      <Link
        href="/memberships"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#84918D] hover:text-[#202C2B]"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Memberships
      </Link>

      {/* Header */}
      <div className="flex flex-col gap-4 rounded-xl border border-[#E4EAE5] bg-white p-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-4">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#075B55] text-lg font-bold text-white">
            {getInitials(member.fullName)}
          </div>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold text-[#202C2B]">{msId} — {member.currentPlanName}</h1>
              <MembershipBadge status={member.status} />
            </div>
            <p className="text-xs text-[#84918D]">
              Member:{" "}
              <Link href={`/members/${member.id}`} className="font-semibold text-[#202C2B] hover:text-[#075B55]">
                {member.fullName} ({member.memberCode})
              </Link>{" "}
              · {member.phone} · {getBranchName(member.branchId)}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {member.status === "Frozen" ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                resumeMembership(member.id);
                toast.success(`Resumed ${member.fullName}'s membership`);
              }}
            >
              <PlayCircle className="h-3.5 w-3.5 text-[#27845C]" />
              Resume
            </Button>
          ) : (
            <Button variant="outline" size="sm" onClick={() => setFreezeOpen(true)}>
              <PauseCircle className="h-3.5 w-3.5 text-[#6D9FC4]" />
              Freeze
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => setTransferOpen(true)}>
            <ArrowLeftRight className="h-3.5 w-3.5" />
            Transfer
          </Button>
          <Button size="sm" onClick={() => setDialogKind("renew")}>
            <RefreshCw className="h-3.5 w-3.5" />
            Renew Plan
          </Button>
        </div>
      </div>

      {/* Membership & Payment Summary */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CreditCard className="h-4 w-4 text-[#075B55]" />
              Plan &amp; Validity Details
            </CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <p className="text-[#84918D]">Selected Plan</p>
              <p className="font-semibold text-[#202C2B]">{member.currentPlanName}</p>
            </div>
            <div>
              <p className="text-[#84918D]">Duration</p>
              <p className="font-semibold text-[#202C2B]">
                {activePlan?.durationMonths ?? 3} Month(s)
              </p>
            </div>
            <div>
              <p className="text-[#84918D]">Start Date</p>
              <p className="font-mono font-semibold">{formatDate(member.planStartDate)}</p>
            </div>
            <div>
              <p className="text-[#84918D]">Expiry Date</p>
              <p className="font-mono font-semibold">{formatDate(member.planEndDate)}</p>
            </div>
            <div>
              <p className="text-[#84918D]">Remaining Days</p>
              <p className={`font-mono font-bold ${remDays <= 0 ? "text-[#D96C6C]" : "text-[#27845C]"}`}>
                {remDays < 0 ? `${Math.abs(remDays)} days overdue` : remDays === 0 ? "Expires today" : `${remDays} days left`}
              </p>
            </div>
            <div>
              <p className="text-[#84918D]">Payment Status &amp; Due</p>
              <p className="font-semibold">
                {member.paymentStatus ?? "Paid"} ·{" "}
                <span className="tabular-nums">{formatINR(member.pendingDue)}</span> due
              </p>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle>Payment Transactions ({memberPayments.length})</CardTitle>
            <CardDescription>Historical settlements preserved across renewals</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {memberPayments.length === 0 ? (
              <p className="text-[#84918D]">No payment receipts recorded yet.</p>
            ) : (
              memberPayments.map((p) => (
                <div key={p.id} className="flex items-center justify-between rounded-lg border border-[#E4EAE5] p-2.5">
                  <div>
                    <p className="font-mono font-semibold">{p.receiptNo} · {p.method}</p>
                    <p className="text-[#84918D]">{p.planName} · {formatDate(p.date)}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-semibold tabular-nums">{formatINR(p.amount)}</p>
                    <StatusBadge status={p.status} />
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Renewal, Freeze & Transfer History */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Renewal History ({member.membershipHistory.length})</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {member.membershipHistory.map((mh) => (
              <div key={mh.id} className="rounded-lg border border-[#E4EAE5] p-2.5">
                <div className="flex justify-between font-semibold">
                  <span>{mh.planName}</span>
                  <StatusBadge status={mh.status} />
                </div>
                <p className="mt-1 font-mono text-[#84918D]">
                  {formatDate(mh.startDate)} → {formatDate(mh.endDate)} · {formatINR(mh.amountPaid)}
                </p>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Freeze History ({memberFreezes.length})</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {memberFreezes.length === 0 ? (
              <p className="text-[#84918D]">No freezes recorded.</p>
            ) : (
              memberFreezes.map((f) => (
                <div key={f.id} className="rounded-lg border border-[#E4EAE5] p-2.5">
                  <div className="flex justify-between font-semibold">
                    <span>{f.days} days freeze</span>
                    <StatusBadge status={f.status} />
                  </div>
                  <p className="mt-1 text-[#84918D]">
                    {formatDate(f.startDate)} → {formatDate(f.endDate)}
                  </p>
                  <p className="mt-0.5 text-[#84918D]">{f.reason}</p>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Transfer History ({memberTransfers.length})</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {memberTransfers.length === 0 ? (
              <p className="text-[#84918D]">No branch transfers recorded.</p>
            ) : (
              memberTransfers.map((t) => (
                <div key={t.id} className="rounded-lg border border-[#E4EAE5] p-2.5">
                  <p className="font-semibold text-[#075B55]">
                    {getBranchName(t.fromBranchId)} → {getBranchName(t.toBranchId)}
                  </p>
                  <p className="mt-1 text-[#84918D]">
                    {formatDate(t.transferDate)} · {t.reason}
                  </p>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Activity Timeline */}
      <MemberActivityTimeline
        activities={member.activities ?? []}
        onAddActivity={(title, description, type) =>
          addMemberNote(member.id, title, description, type)
        }
      />

      <FreezeMembershipDialog
        key={`frz-det-${member.id}`}
        open={freezeOpen}
        onOpenChange={setFreezeOpen}
        member={member}
        plan={activePlan}
      />

      <TransferMembershipDialog
        key={`trf-det-${member.id}`}
        open={transferOpen}
        onOpenChange={setTransferOpen}
        member={member}
        branches={gymBranches}
      />

      <MemberActionDialogs
        key={`act-${member.id}-${dialogKind ?? "none"}`}
        member={member}
        dialogKind={dialogKind}
        onClose={() => setDialogKind(null)}
        plans={gymPlans}
        trainers={gymTrainers}
        branches={gymBranches}
      />
    </div>
  );
}
