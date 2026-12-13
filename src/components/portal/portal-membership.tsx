"use client";

import React, { useMemo, useState } from "react";
import { CheckCircle2, Download, Dumbbell, FileText, QrCode, RefreshCw, ShieldCheck } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/shared/status-badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useGymStore } from "@/store/useGymStore";
import { Member } from "@/types/gym";
import { formatDate, formatINR, getInitials } from "@/lib/format";
import { toast } from "sonner";

export function PortalMembership({ member }: { member: Member }) {
  const gyms = useGymStore((s) => s.gyms);
  const plans = useGymStore((s) => s.plans);
  const memberRenewalRequests = useGymStore((s) => s.memberRenewalRequests);
  const submitMemberRenewalRequest = useGymStore((s) => s.submitMemberRenewalRequest);

  const [plansOpen, setPlansOpen] = useState(false);
  const [termsOpen, setTermsOpen] = useState(false);

  const gym = gyms.find((g) => g.id === member.gymId) ?? gyms[0];
  const currentPlan = plans.find((p) => p.id === member.currentPlanId);
  const gymPlans = plans.filter((p) => p.gymId === member.gymId);

  const daysRemaining = useMemo(() => {
    const diff = new Date(member.planEndDate).getTime() - new Date("2026-12-11").getTime();
    return Math.max(0, Math.ceil(diff / 86400000));
  }, [member.planEndDate]);

  const memberRequests = memberRenewalRequests.filter((r) => r.memberId === member.id);

  const handleDownloadCard = () => {
    const cardText = [
      `${gym?.name ?? "IronPeak Fitness"} — DIGITAL MEMBERSHIP CARD (DEMO)`,
      `Member Name: ${member.fullName}`,
      `Member ID: ${member.memberCode}`,
      `Plan: ${member.currentPlanName}`,
      `Validity: ${member.planStartDate} to ${member.planEndDate}`,
      `Status: ${member.status}`,
      `Note: QR placeholder is for prototype display only.`,
    ].join("\n");
    const blob = new Blob([cardText], { type: "text/plain;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${member.memberCode}-membership-card-demo.txt`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Downloaded simulated Digital Membership Card");
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Teal Digital Membership Card */}
        <Card className="lg:col-span-5 border-[#064943] bg-[#075B55] text-white shadow-[0_8px_24px_rgba(7,91,85,0.16)]">
          <CardContent className="p-5 space-y-5">
            <div className="flex items-center justify-between border-b border-white/15 pb-3">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#0B7168] border border-white/15 text-[#A8D5C8]">
                  <Dumbbell className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-xs font-bold text-white">{gym?.name ?? "IronPeak Fitness"}</p>
                  <p className="text-[10px] text-[#A8D5C8]">Official Digital Member Pass (Demo)</p>
                </div>
              </div>
              <StatusBadge status={member.status} />
            </div>

            <div className="flex items-center gap-3.5">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#A8D5C8] text-base font-bold text-[#064943]">
                {getInitials(member.fullName)}
              </div>
              <div>
                <p className="text-base font-bold text-white">{member.fullName}</p>
                <p className="font-mono text-xs text-[#A8D5C8] font-semibold">{member.memberCode}</p>
                <p className="text-xs text-[#DCECE5]">{member.currentPlanName}</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 rounded-xl border border-white/15 bg-[#0B7168] p-3 text-xs">
              <div>
                <p className="text-[10px] text-[#A8D5C8]">Start Date</p>
                <p className="font-semibold text-white">{formatDate(member.planStartDate)}</p>
              </div>
              <div>
                <p className="text-[10px] text-[#A8D5C8]">Expiry Date</p>
                <p className="font-semibold text-white">{formatDate(member.planEndDate)}</p>
              </div>
            </div>

            {/* QR Code Placeholder */}
            <div className="flex items-center justify-between gap-4 rounded-xl border border-dashed border-white/25 bg-[#064943]/70 p-4">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-white">
                <QrCode className="h-11 w-11 text-[#075B55]" />
              </div>
              <div className="text-xs">
                <p className="font-semibold text-white">Gate Check-in QR Placeholder</p>
                <p className="mt-0.5 text-[11px] text-[#DCECE5]">
                  Simulated display card only. Live access-control QR tokens will be issued by the backend later.
                </p>
              </div>
            </div>

            <Button
              variant="outline"
              className="w-full border-white/20 bg-[#0B7168] text-white hover:bg-white hover:text-[#075B55]"
              onClick={handleDownloadCard}
            >
              <Download className="h-4 w-4" />
              Download Membership Card (Demo)
            </Button>
          </CardContent>
        </Card>

        {/* My Membership Details */}
        <Card className="lg:col-span-7">
          <CardHeader>
            <div className="flex items-start justify-between gap-2">
              <div>
                <CardTitle className="text-base">My Membership Details</CardTitle>
                <CardDescription>Plan benefits, remaining validity, and renewal options</CardDescription>
              </div>
              <Badge variant="default">{daysRemaining} Days Remaining</Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div className="rounded-lg border border-[#E4EAE5] p-3">
                <p className="text-[10px] text-[#84918D]">Active Plan</p>
                <p className="mt-1 font-semibold text-[#202C2B]">{member.currentPlanName}</p>
              </div>
              <div className="rounded-lg border border-[#E4EAE5] p-3">
                <p className="text-[10px] text-[#84918D]">Renewal Price</p>
                <p className="mt-1 font-bold text-[#075B55] tabular-nums">
                  {formatINR(currentPlan?.priceInr ?? 9000)}
                </p>
              </div>
              <div className="rounded-lg border border-[#E4EAE5] p-3">
                <p className="text-[10px] text-[#84918D]">Status</p>
                <div className="mt-1">
                  <StatusBadge status={member.status} />
                </div>
              </div>
            </div>

            <div className="rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-3.5 space-y-2">
              <p className="font-semibold text-[#202C2B]">Included Plan Features</p>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                <span className="flex items-center gap-1.5 text-[#202C2B]">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#27845C]" />
                  Full Gym Floor &amp; Cardio Access
                </span>
                <span className="flex items-center gap-1.5 text-[#202C2B]">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#27845C]" />
                  {currentPlan?.groupClassAccess !== false ? "Group Studio Classes Included" : "Add-on Classes Available"}
                </span>
                <span className="flex items-center gap-1.5 text-[#202C2B]">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#27845C]" />
                  Freeze Allowance: {currentPlan?.freezeLimitDays ?? 15} Days
                </span>
                <span className="flex items-center gap-1.5 text-[#202C2B]">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#27845C]" />
                  PT Sessions Included: {currentPlan?.ptSessionsIncluded ?? 1}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                onClick={() => {
                  submitMemberRenewalRequest(
                    member.id,
                    currentPlan?.id ?? "plan-1",
                    member.currentPlanName
                  );
                  toast.success(
                    "Renewal request submitted for staff review (membership will activate after desk verification)"
                  );
                }}
              >
                <RefreshCw className="h-4 w-4" />
                Request Renewal
              </Button>
              <Button variant="outline" onClick={() => setPlansOpen(true)}>
                View Available Plans
              </Button>
              <Button variant="ghost" onClick={() => setTermsOpen(true)}>
                <FileText className="h-4 w-4" />
                Membership Terms
              </Button>
            </div>

            {memberRequests.length > 0 && (
              <div className="rounded-lg border border-[#A8D5C8] bg-[#E8F3EF] p-3 space-y-1">
                <p className="font-semibold text-[#075B55]">Your Renewal Requests (Pending Staff Confirmation)</p>
                {memberRequests.map((req) => (
                  <p key={req.id} className="text-[11px] text-[#B45309]">
                    • {req.planName} requested on {formatDate(req.requestedAt)} — {req.status}
                  </p>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Membership History */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Membership History</CardTitle>
          <CardDescription>Previous &amp; current subscription cycles</CardDescription>
        </CardHeader>
        <CardContent>
          {member.membershipHistory.length === 0 ? (
            <p className="py-4 text-center text-xs text-[#84918D]">
              Current plan: {member.currentPlanName} ({formatDate(member.planStartDate)} → {formatDate(member.planEndDate)})
            </p>
          ) : (
            <div className="divide-y divide-[#E4EAE5] text-xs">
              {member.membershipHistory.map((h) => (
                <div key={h.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div>
                    <p className="font-semibold text-[#202C2B]">{h.planName}</p>
                    <p className="text-[#84918D]">
                      {formatDate(h.startDate)} → {formatDate(h.endDate)}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono font-semibold">{formatINR(h.amountPaid)}</span>
                    <StatusBadge status={h.status} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Available Plans Modal */}
      <Dialog open={plansOpen} onOpenChange={setPlansOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Available Gym Membership Plans</DialogTitle>
            <DialogDescription>Request a renewal or upgrade at the front desk</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {gymPlans.map((p) => (
              <div key={p.id} className="rounded-xl border border-[#E4EAE5] p-3.5 text-xs space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#202C2B]">{p.name}</span>
                  <span className="font-bold text-[#075B55]">{formatINR(p.priceInr)}</span>
                </div>
                <p className="text-[#84918D]">{p.description}</p>
                <Button
                  size="sm"
                  variant="outline"
                  className="w-full"
                  onClick={() => {
                    submitMemberRenewalRequest(member.id, p.id, p.name);
                    toast.success(`Requested "${p.name}" renewal/upgrade (pending staff approval)`);
                    setPlansOpen(false);
                  }}
                >
                  Request This Plan
                </Button>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      {/* Terms Modal */}
      <Dialog open={termsOpen} onOpenChange={setTermsOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#075B55]" />
              Membership Terms &amp; Club Guidelines
            </DialogTitle>
          </DialogHeader>
          <ul className="list-disc pl-4 space-y-2 text-xs text-[#84918D]">
            <li>Memberships are non-refundable once activated; freeze requests follow plan freeze limits.</li>
            <li>Renewal requests submitted in the Member Portal are activated only after front-desk or payment confirmation.</li>
            <li>Group class bookings can be cancelled up to 4 hours prior to class start time.</li>
            <li>Carry clean indoor training shoes and a towel inside studio zones.</li>
          </ul>
        </DialogContent>
      </Dialog>
    </div>
  );
}
