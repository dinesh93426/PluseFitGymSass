"use client";

import React from "react";
import { Check, Crown } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { GymOrganization } from "@/types/gym";
import { formatINR } from "@/lib/format";
import { toast } from "sonner";

const SAAS_TIERS: {
  tier: GymOrganization["subscriptionTier"];
  price: number;
  desc: string;
  features: string[];
}[] = [
  {
    tier: "Starter",
    price: 3999,
    desc: "Single-branch studios up to 300 members",
    features: ["Members & Plans", "QR Check-in", "GST Invoices", "Standard Reports"],
  },
  {
    tier: "Growth",
    price: 7999,
    desc: "Multi-branch gyms with WhatsApp & CRM",
    features: ["Up to 3 Branches", "WhatsApp Automation", "CRM Kanban", "Trainer Payroll"],
  },
  {
    tier: "Enterprise",
    price: 14999,
    desc: "Full AI Intelligence & unlimited branches",
    features: [
      "Unlimited Branches",
      "AI Retention & Leakage",
      "AI Business Copilot",
      "Dedicated Biometric Bridge",
    ],
  },
];

const DEMO_BILLING_HISTORY = [
  { id: "inv-os-12", date: "01 Dec 2026", plan: "Enterprise (Monthly)", amount: 17699, status: "Paid" },
  { id: "inv-os-11", date: "01 Nov 2026", plan: "Enterprise (Monthly)", amount: 17699, status: "Paid" },
  { id: "inv-os-10", date: "01 Oct 2026", plan: "Growth (Monthly)", amount: 9439, status: "Paid" },
];

export default function SubscriptionBillingPage() {
  const { activeGym, gymBranches, filterByScope } = useTenantContext();
  const members = useGymStore((s) => s.members);
  const gymMembers = filterByScope(members);
  const updateGymProfile = useGymStore((s) => s.updateGymProfile);
  const businessSettings = useGymStore((s) => s.businessSettings);
  const updateBusinessSettings = useGymStore((s) => s.updateBusinessSettings);

  const isAnnual = businessSettings.billingCycle === "Annual";
  const effectiveMultiplier = isAnnual ? 0.85 : 1;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Subscription & Platform Billing"
        description={`Manage PulseFit OS SaaS plan, usage summary, and billing history for ${activeGym?.name} (Demo).`}
      />

      <Card className="p-5 border-[#E4EAE5]">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#E8F3EF] text-[#075B55]">
              <Crown className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-base font-bold text-[#202C2B]">
                  Current Plan: {activeGym?.subscriptionTier} ({businessSettings.billingCycle})
                </p>
                <Badge variant="success">Active</Badge>
              </div>
              <p className="text-xs text-[#84918D]">
                {gymBranches.length} active branch(es) · {gymMembers.length} member records · Renewal: 01 Jan 2027 ·{" "}
                <strong className="text-[#202C2B]">
                  {formatINR(Math.round((activeGym?.monthlySaasFee ?? 14999) * effectiveMultiplier))}/mo
                </strong>
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant={isAnnual ? "default" : "outline"}
              className={isAnnual ? "bg-[#202C2B] text-white" : ""}
              onClick={() => {
                const next = isAnnual ? "Monthly" : "Annual";
                updateBusinessSettings({ billingCycle: next });
                toast.success(`Switched billing cycle preview to ${next}.`);
              }}
            >
              {isAnnual ? "Annual Billing (15% Off)" : "Switch to Annual (Save 15%)"}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => toast.success("Downloaded simulated PulseFit OS GST tax receipt.")}
            >
              Download Platform Invoice
            </Button>
          </div>
        </div>

        {/* Usage Summary */}
        <div className="mt-4 grid grid-cols-2 gap-3 border-t border-[#EEF2EA] pt-4 text-xs sm:grid-cols-4">
          <div className="rounded-lg bg-[#EEF2EA] p-3">
            <p className="text-[#84918D]">Branches Used</p>
            <p className="mt-0.5 text-sm font-semibold text-[#202C2B]">{gymBranches.length} / Unlimited</p>
          </div>
          <div className="rounded-lg bg-[#EEF2EA] p-3">
            <p className="text-[#84918D]">Active Roster</p>
            <p className="mt-0.5 text-sm font-semibold text-[#202C2B]">{gymMembers.length} profiles</p>
          </div>
          <div className="rounded-lg bg-[#EEF2EA] p-3">
            <p className="text-[#84918D]">WhatsApp Quota (Demo)</p>
            <p className="mt-0.5 text-sm font-semibold text-[#202C2B]">3,420 / 10,000 msgs</p>
          </div>
          <div className="rounded-lg bg-[#EEF2EA] p-3">
            <p className="text-[#84918D]">Cloudflare R2 Storage</p>
            <p className="mt-0.5 text-sm font-semibold text-[#202C2B]">1.8 GB / 50 GB</p>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {SAAS_TIERS.map((plan) => {
          const isCurrent = activeGym?.subscriptionTier === plan.tier;
          const displayPrice = Math.round(plan.price * effectiveMultiplier);
          return (
            <Card
              key={plan.tier}
              className={`flex flex-col justify-between ${isCurrent ? "border-[#075B55] ring-1 ring-[#075B55]/20" : ""}`}
            >
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle className="text-base">{plan.tier}</CardTitle>
                  {isCurrent && <Badge variant="default">Current Plan</Badge>}
                </div>
                <CardDescription>{plan.desc}</CardDescription>
                <p className="pt-2 text-2xl font-bold text-[#202C2B] tabular-nums">
                  {formatINR(displayPrice)}
                  <span className="text-xs font-normal text-[#84918D]"> / month + GST</span>
                </p>
              </CardHeader>
              <CardContent className="space-y-4">
                <ul className="space-y-2 text-xs text-[#202C2B]">
                  {plan.features.map((f) => (
                    <li key={f} className="flex items-center gap-2">
                      <Check className="h-3.5 w-3.5 text-[#27845C]" />
                      {f}
                    </li>
                  ))}
                </ul>
                <Button
                  className="w-full"
                  variant={isCurrent ? "outline" : "default"}
                  disabled={isCurrent}
                  onClick={() => {
                    if (!activeGym) return;
                    updateGymProfile(activeGym.id, {
                      subscriptionTier: plan.tier,
                      monthlySaasFee: plan.price,
                    });
                    toast.success(`Simulated plan change to ${plan.tier} for ${activeGym.name}.`);
                  }}
                >
                  {isCurrent ? "Active Plan" : `Switch to ${plan.tier}`}
                </Button>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Billing History */}
      <Card className="p-5 border-[#E4EAE5] space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[#202C2B]">SaaS Billing History (Demo Data)</h3>
          <Badge variant="neutral">GST Inclusive (18%)</Badge>
        </div>
        <div className="divide-y divide-[#EEF2EA]">
          {DEMO_BILLING_HISTORY.map((row) => (
            <div key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
              <div>
                <p className="font-medium text-[#202C2B]">{row.plan}</p>
                <p className="text-[#84918D]">Billed on {row.date}</p>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-semibold text-[#202C2B]">{formatINR(row.amount)}</span>
                <Badge variant="success">{row.status}</Badge>
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
