"use client";

import React, { useMemo, useState } from "react";
import { ArrowRight, CheckCircle2, Search } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SelectField } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { MembershipBadge } from "@/components/members/membership-badge";
import { useGymStore } from "@/store/useGymStore";
import { Member, MembershipPlan, PaymentTransaction } from "@/types/gym";
import { formatDate, formatINR, getLocalYmd } from "@/lib/format";
import { toast } from "sonner";

function addDuration(startIso: string, months: number, customDays: number | null): string {
  const d = new Date(startIso);
  if (Number.isNaN(d.getTime())) return getLocalYmd(30);
  if (customDays && customDays > 0) {
    d.setDate(d.getDate() + customDays);
  } else {
    d.setMonth(d.getMonth() + months);
  }
  return d.toISOString().slice(0, 10);
}

export function RenewalWizard({
  members,
  plans,
  initialMemberId,
  onCompleted,
}: {
  members: Member[];
  plans: MembershipPlan[];
  initialMemberId?: string;
  onCompleted?: () => void;
}) {
  const renewMembershipAdvanced = useGymStore((s) => s.renewMembershipAdvanced);

  const [memberSearch, setMemberSearch] = useState("");
  const [selectedMemberId, setSelectedMemberId] = useState(
    initialMemberId || members.find((m) => m.status === "Expiring Soon" || m.status === "Expired")?.id || members[0]?.id || ""
  );
  const [selectedPlanId, setSelectedPlanId] = useState(plans[1]?.id ?? plans[0]?.id ?? "");
  const [renewalMode, setRenewalMode] = useState<"standard" | "early" | "custom">("standard");
  const todayYmd = getLocalYmd();
  const [startDate, setStartDate] = useState(todayYmd);
  const [customDays, setCustomDays] = useState(45);
  const [discountInr, setDiscountInr] = useState(0);
  const [regFeeInr, setRegFeeInr] = useState(0);
  const [paymentStatus, setPaymentStatus] = useState<"Paid" | "Partial" | "Pending">("Paid");
  const [paymentMethod, setPaymentMethod] = useState<PaymentTransaction["method"]>("UPI");

  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    if (!q) return members;
    return members.filter(
      (m) =>
        m.fullName.toLowerCase().includes(q) ||
        m.memberCode.toLowerCase().includes(q) ||
        m.phone.toLowerCase().includes(q)
    );
  }, [members, memberSearch]);

  const activeMember = useMemo(
    () => members.find((m) => m.id === selectedMemberId) ?? members[0],
    [members, selectedMemberId]
  );

  const currentPlan = useMemo(
    () => plans.find((p) => p.id === activeMember?.currentPlanId),
    [plans, activeMember]
  );
  const targetPlan = useMemo(
    () => plans.find((p) => p.id === selectedPlanId) ?? plans[0],
    [plans, selectedPlanId]
  );

  const effectiveStart =
    renewalMode === "early" && activeMember && activeMember.planEndDate > todayYmd
      ? activeMember.planEndDate
      : startDate;

  const computedExpiry = addDuration(
    effectiveStart,
    targetPlan?.durationMonths ?? 1,
    renewalMode === "custom" ? customDays : null
  );

  const basePrice = targetPlan?.priceInr ?? 1000;
  const finalAmount = Math.max(0, basePrice + Number(regFeeInr || 0) - Number(discountInr || 0));

  const transitionTag = useMemo(() => {
    if (!currentPlan || !targetPlan) return "Renewal";
    if (activeMember?.status === "Expired") return "Post-Expiry Reactivation";
    if (renewalMode === "early") return "Early Renewal";
    if (targetPlan.priceInr > currentPlan.priceInr) return "Plan Upgrade";
    if (targetPlan.priceInr < currentPlan.priceInr) return "Plan Downgrade";
    return "Same-Tier Renewal";
  }, [currentPlan, targetPlan, activeMember, renewalMode]);

  const handleConfirm = () => {
    if (!activeMember || !targetPlan) return;
    const res = renewMembershipAdvanced({
      memberId: activeMember.id,
      planId: targetPlan.id,
      planName: renewalMode === "custom" ? `${targetPlan.name} (${customDays}d)` : targetPlan.name,
      startDate: effectiveStart,
      endDate: computedExpiry,
      finalAmount,
      paymentStatus,
      method: paymentMethod,
    });

    if (!res.ok) {
      toast.error(res.message);
      return;
    }
    toast.success(res.message);
    onCompleted?.();
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Steps 1–9 Form */}
      <Card className="lg:col-span-7">
        <CardHeader className="border-b border-[#E4EAE5] pb-3">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Membership Renewal Workflow</CardTitle>
              <CardDescription>
                Supports early renewals, post-expiry reactivations, upgrades, downgrades &amp; custom durations
              </CardDescription>
            </div>
            <Badge variant="default">{transitionTag}</Badge>
          </div>
        </CardHeader>

        <CardContent className="pt-4 space-y-4 text-xs">
          {/* Step 1: Search & Select Member */}
          <div className="space-y-2">
            <Label>1. Search &amp; Select Member</Label>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[#A3ADA8]" />
                <Input
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  placeholder="Filter by name, ID, or phone..."
                  className="pl-8"
                />
              </div>
              <SelectField
                aria-label="Select member"
                value={activeMember?.id ?? ""}
                onChange={(e) => {
                  const id = e.target.value;
                  setSelectedMemberId(id);
                  const found = members.find((m) => m.id === id);
                  if (found) setSelectedPlanId(found.currentPlanId);
                }}
                options={filteredMembers.map((m) => ({
                  label: `${m.fullName} (${m.memberCode}) · ${m.status}`,
                  value: m.id,
                }))}
              />
            </div>
          </div>

          {/* Step 2: Current Membership Banner */}
          {activeMember && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-3">
              <div>
                <p className="font-semibold text-[#202C2B]">
                  Current: {activeMember.currentPlanName}
                </p>
                <p className="text-[#84918D] font-mono">
                  {formatDate(activeMember.planStartDate)} → {formatDate(activeMember.planEndDate)}
                </p>
              </div>
              <MembershipBadge status={activeMember.status} />
            </div>
          )}

          {/* Step 3 & 4: New Plan & Renewal Mode */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>2. Select New Membership Plan</Label>
              <SelectField
                value={selectedPlanId}
                onChange={(e) => setSelectedPlanId(e.target.value)}
                options={plans.map((p) => ({
                  label: `${p.name} — ${formatINR(p.priceInr)}`,
                  value: p.id,
                }))}
              />
            </div>

            <div className="space-y-1.5">
              <Label>3. Renewal Timing Mode</Label>
              <SelectField
                value={renewalMode}
                onChange={(e) => setRenewalMode(e.target.value as "standard" | "early" | "custom")}
                options={[
                  { label: "Standard / Post-Expiry (Start Chosen Date)", value: "standard" },
                  { label: "Early Renewal (Starts After Current Expiry)", value: "early" },
                  { label: "Custom Duration (Days)", value: "custom" },
                ]}
              />
            </div>

            <div className="space-y-1.5">
              <Label>4. Start Date</Label>
              <Input
                type="date"
                value={effectiveStart}
                disabled={renewalMode === "early"}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </div>

            {renewalMode === "custom" ? (
              <div className="space-y-1.5">
                <Label>Custom Duration (Days)</Label>
                <Input
                  type="number"
                  min={7}
                  max={730}
                  value={customDays}
                  onChange={(e) => setCustomDays(Number(e.target.value))}
                />
              </div>
            ) : (
              <div className="space-y-1.5">
                <Label>5. Calculated Expiry Date</Label>
                <Input value={computedExpiry} readOnly className="bg-[#EEF2EA] font-mono" />
              </div>
            )}
          </div>

          {/* Step 6–9: Discount, Fee, Payment Status */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="space-y-1.5">
              <Label>Discount (₹)</Label>
              <Input
                type="number"
                min={0}
                value={discountInr}
                onChange={(e) => setDiscountInr(Number(e.target.value))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Reg. Fee (₹)</Label>
              <Input
                type="number"
                min={0}
                value={regFeeInr}
                onChange={(e) => setRegFeeInr(Number(e.target.value))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Payment Status</Label>
              <SelectField
                value={paymentStatus}
                onChange={(e) => setPaymentStatus(e.target.value as "Paid" | "Partial" | "Pending")}
                options={[
                  { label: "Paid", value: "Paid" },
                  { label: "Partial (50%)", value: "Partial" },
                  { label: "Pending", value: "Pending" },
                ]}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Payment Mode</Label>
              <SelectField
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentTransaction["method"])}
                options={["UPI", "Razorpay", "Credit/Debit Card", "Cash", "Bank Transfer"].map((m) => ({
                  label: m,
                  value: m,
                }))}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Renewal Summary & Confirmation */}
      <Card className="lg:col-span-5 h-fit border-[#A8D5C8] bg-[#FFFFFF]">
        <CardHeader>
          <CardTitle>Renewal Summary</CardTitle>
          <CardDescription>Verify pricing, dates &amp; transition type before confirming</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 text-xs">
          {activeMember && targetPlan && (
            <>
              <div className="rounded-xl border border-[#E4EAE5] bg-white p-3.5 space-y-2">
                <div className="flex justify-between">
                  <span className="text-[#84918D]">Member:</span>
                  <span className="font-semibold text-[#202C2B]">{activeMember.fullName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#84918D]">Transition:</span>
                  <span className="font-semibold text-[#075B55]">{transitionTag}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#84918D]">Plan:</span>
                  <span className="font-semibold text-[#202C2B] flex items-center gap-1">
                    {currentPlan?.name ?? "Plan"} <ArrowRight className="h-3 w-3 text-[#A3ADA8]" /> {targetPlan.name}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#84918D]">New Validity:</span>
                  <span className="font-mono font-semibold">
                    {formatDate(effectiveStart)} → {formatDate(computedExpiry)}
                  </span>
                </div>
              </div>

              <div className="rounded-xl border border-[#E4EAE5] bg-white p-3.5 space-y-1.5">
                <div className="flex justify-between text-[#84918D]">
                  <span>Plan Base Price</span>
                  <span className="font-mono tabular-nums">{formatINR(basePrice)}</span>
                </div>
                <div className="flex justify-between text-[#84918D]">
                  <span>Registration Fee</span>
                  <span className="font-mono tabular-nums">+{formatINR(regFeeInr)}</span>
                </div>
                <div className="flex justify-between text-[#27845C]">
                  <span>Discount Applied</span>
                  <span className="font-mono tabular-nums">-{formatINR(discountInr)}</span>
                </div>
                <div className="border-t border-[#E4EAE5] pt-2 flex justify-between text-sm font-bold text-[#202C2B]">
                  <span>Final Payable</span>
                  <span className="text-[#075B55] tabular-nums">{formatINR(finalAmount)}</span>
                </div>
              </div>

              <Button className="w-full" onClick={handleConfirm}>
                <CheckCircle2 className="h-4 w-4" />
                Confirm &amp; Activate Renewal
              </Button>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
