"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Check, Crown, Download, FileText, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shared/page-header";
import { useInAppDialog } from "@/components/shared/in-app-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuthStore } from "@/store/useAuthStore";
import { formatINR } from "@/lib/format";
import {
  saasBillingService,
  type SaasBillingOverview,
  type SaasPlan,
} from "@/services/saas-billing.service";

function asPrice(value: string | number) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function formatDate(value: string | null | undefined) {
  if (!value) return "Not scheduled";
  return new Date(value).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function getLimit(plan: SaasPlan, field: "maxMembers" | "maxBranches" | "maxStaff") {
  const limit = plan[field];
  return limit < 0 ? "Unlimited" : limit.toLocaleString("en-IN");
}

export default function SubscriptionBillingPage() {
  const dialog = useInAppDialog();
  const user = useAuthStore((state) => state.user);
  const [overview, setOverview] = useState<SaasBillingOverview | null>(null);
  const [plans, setPlans] = useState<SaasPlan[]>([]);
  const [annual, setAnnual] = useState(false);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);

  const reload = async () => {
    try {
      const [billing, publicPlans] = await Promise.all([
        saasBillingService.getCurrent(),
        saasBillingService.listPlans(),
      ]);
      setOverview(billing);
      setPlans(publicPlans);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load subscription details.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      saasBillingService.getCurrent(),
      saasBillingService.listPlans(),
    ])
      .then(([billing, publicPlans]) => {
        if (cancelled) return;
        setOverview(billing);
        setPlans(publicPlans);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          toast.error(error instanceof Error ? error.message : "Could not load subscription details.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const current = overview?.subscription ?? null;
  const currentPlanId = current?.subscriptionPlan.id;
  const currentPrice = useMemo(() => {
    if (!current) return 0;
    return asPrice(
      current.cycle === "ANNUAL"
        ? current.subscriptionPlan.annualPriceInr
        : current.subscriptionPlan.monthlyPriceInr
    );
  }, [current]);

  const startCheckout = async (plan: SaasPlan) => {
    const price = asPrice(annual ? plan.annualPriceInr : plan.monthlyPriceInr);
    const billingPeriod = annual ? "annual" : "monthly";
    const confirmed = await dialog.confirm({
      title: `Switch to ${plan.name}`,
      message: `Continue to ${plan.name} ${billingPeriod} billing${price > 0 ? ` at ${formatINR(price)}${annual ? " per year" : " per month"}` : ""}? Payment will be handled by VYQORA's configured payment provider.`,
      confirmText: "Continue",
    });
    if (!confirmed) return;

    setWorking(true);
    try {
      const checkout = await saasBillingService.startCheckout({
        planId: plan.id,
        cycle: annual ? "ANNUAL" : "MONTHLY",
        billingName: user?.fullName ?? overview?.organization.name ?? "",
        billingEmail: user?.email ?? overview?.organization.email ?? "",
      });
      if (checkout.changeScheduledAt) {
        toast.success(`Plan change scheduled for ${formatDate(checkout.changeScheduledAt)}.`);
        await reload();
        return;
      }
      if (!checkout.checkoutUrl) {
        toast.error("The payment provider did not return a checkout URL. No payment was recorded.");
        await reload();
        return;
      }
      window.location.assign(checkout.checkoutUrl);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not start recurring checkout.");
    } finally {
      setWorking(false);
    }
  };

  const cancelSubscription = async () => {
    const endDate = formatDate(current?.currentPeriodEnd);
    const confirmed = await dialog.confirm({
      title: "Cancel subscription",
      message: `Cancel the ${current?.subscriptionPlan.name ?? "current"} plan at the end of this billing period (${endDate})? Access continues until then.`,
      confirmText: "Cancel subscription",
      variant: "danger",
    });
    if (!confirmed) return;

    setWorking(true);
    try {
      await saasBillingService.cancel("Cancelled by gym owner");
      toast.success("Cancellation requested. Your current access remains through the billing period.");
      await reload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not cancel subscription.");
    } finally {
      setWorking(false);
    }
  };

  const reactivateSubscription = async () => {
    const confirmed = await dialog.confirm({
      title: "Reactivate subscription",
      message: "Reactivate recurring billing for the current plan?",
      confirmText: "Reactivate",
    });
    if (!confirmed) return;
    setWorking(true);
    try {
      await saasBillingService.reactivate();
      toast.success("Subscription reactivated.");
      await reload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not reactivate subscription.");
    } finally {
      setWorking(false);
    }
  };

  const usageRows = current
    ? [
        ["Active members", overview?.usage.members ?? 0, current.subscriptionPlan.maxMembers],
        ["Branches", overview?.usage.branches ?? 0, current.subscriptionPlan.maxBranches],
        ["Staff accounts", overview?.usage.staff ?? 0, current.subscriptionPlan.maxStaff],
      ] as const
    : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Subscription & Platform Billing"
        description="Manage your VYQORA SaaS plan and invoices. Gym-member collections remain in Payments."
      />

      <Card className="border-[#E4EAE5] p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#E8F3EF] text-[#075B55]">
              <Crown className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-base font-bold text-[#202C2B]">
                  {loading ? "Loading subscription…" : current ? `${current.subscriptionPlan.name} plan` : "No active plan"}
                </p>
                {current && <Badge variant={current.status === "ACTIVE" ? "success" : "neutral"}>{current.status}</Badge>}
              </div>
              <p className="mt-1 text-xs text-[#84918D]">
                {current
                  ? current.status === "TRIALING"
                    ? `Trial ends ${formatDate(current.trialEnd)}`
                    : `Next billing date: ${formatDate(current.nextBillingAt ?? current.currentPeriodEnd)}`
                  : "Choose a plan to start a trial or paid subscription."}
                {current && current.status === "ACTIVE" && ` · ${formatINR(currentPrice)}${current.cycle === "ANNUAL" ? "/year" : "/month"}`}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => void reload()} disabled={loading || working}>
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </Button>
            {current?.cancelAtPeriodEnd ? (
              <Button size="sm" onClick={() => void reactivateSubscription()} disabled={working}>
                Reactivate plan
              </Button>
            ) : current && current.status !== "CANCELLED" ? (
              <Button size="sm" variant="outline" onClick={() => void cancelSubscription()} disabled={working}>
                Cancel subscription
              </Button>
            ) : null}
          </div>
        </div>

        {current && overview && (
          <div className="mt-5 grid grid-cols-1 gap-3 border-t border-[#EEF2EA] pt-4 sm:grid-cols-3">
            {usageRows.map(([label, used, limit]) => (
              <div key={label} className="rounded-lg bg-[#EEF2EA] p-3">
                <p className="text-xs text-[#84918D]">{label}</p>
                <p className="mt-1 text-sm font-semibold text-[#202C2B]">
                  {used.toLocaleString("en-IN")} / {limit < 0 ? "Unlimited" : limit.toLocaleString("en-IN")}
                </p>
              </div>
            ))}
          </div>
        )}
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[#202C2B]">Available plans</h2>
          <p className="text-sm text-[#84918D]">Plan prices and limits are configured by VYQORA administrators.</p>
        </div>
        <div className="flex items-center gap-1 rounded-lg border border-[#E4EAE5] bg-white p-1">
          <Button size="sm" variant={!annual ? "default" : "ghost"} onClick={() => setAnnual(false)}>Monthly</Button>
          <Button size="sm" variant={annual ? "default" : "ghost"} onClick={() => setAnnual(true)}>Annual</Button>
        </div>
      </div>

      {loading ? (
        <Card className="p-6 text-sm text-[#84918D]">Loading plans…</Card>
      ) : plans.length === 0 ? (
        <Card className="p-6 text-sm text-[#84918D]">No public subscription plans are configured yet.</Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {plans.map((plan) => {
            const price = asPrice(annual ? plan.annualPriceInr : plan.monthlyPriceInr);
            const isCurrent = currentPlanId === plan.id;
            return (
              <Card key={plan.id} className={`flex flex-col ${isCurrent ? "border-[#075B55] ring-1 ring-[#075B55]/20" : ""}`}>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-base">{plan.name}</CardTitle>
                    {isCurrent && <Badge variant="default">Current plan</Badge>}
                    {plan.isCustom && <Badge variant="neutral">Custom</Badge>}
                  </div>
                  <CardDescription>{plan.description}</CardDescription>
                  <p className="pt-2 text-2xl font-bold text-[#202C2B]">
                    {price > 0 ? formatINR(price) : "Contact sales"}
                    {price > 0 && <span className="text-xs font-normal text-[#84918D]"> / {annual ? "year" : "month"}</span>}
                  </p>
                  {plan.trialEligible && plan.trialDays > 0 && (
                    <p className="text-xs text-[#84918D]">{plan.trialDays}-day free trial available for eligible organizations.</p>
                  )}
                </CardHeader>
                <CardContent className="flex flex-1 flex-col justify-between gap-4">
                  <div className="space-y-2 text-xs text-[#202C2B]">
                    <p>Up to {getLimit(plan, "maxMembers")} active members</p>
                    <p>Up to {getLimit(plan, "maxBranches")} branches</p>
                    <p>Up to {getLimit(plan, "maxStaff")} staff accounts</p>
                    <ul className="space-y-2 border-t border-[#EEF2EA] pt-3">
                      {(plan.features ?? []).map((feature) => (
                        <li key={feature} className="flex items-start gap-2">
                          <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#27845C]" />
                          {feature}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <Button
                    className="w-full"
                    variant={isCurrent ? "outline" : "default"}
                    disabled={isCurrent || working || plan.isCustom}
                    onClick={() => void startCheckout(plan)}
                  >
                    {isCurrent ? "Current plan" : plan.isCustom ? "Contact sales" : `Choose ${plan.name}`}
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Card className="space-y-3 border-[#E4EAE5] p-5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[#202C2B]">VYQORA invoices & payment history</h3>
            <p className="text-xs text-[#84918D]">Separate from invoices and payments collected from your gym members.</p>
          </div>
          <FileText className="h-4 w-4 text-[#075B55]" />
        </div>
        {overview?.invoices.length ? (
          <div className="divide-y divide-[#EEF2EA]">
            {overview.invoices.map((invoice) => (
              <div key={invoice.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs">
                <div>
                  <p className="font-medium text-[#202C2B]">{invoice.invoiceNumber} · {invoice.subscriptionPlan.name}</p>
                  <p className="text-[#84918D]">{formatDate(invoice.createdAt)}</p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-semibold">{formatINR(invoice.totalPaise / 100)}</span>
                  <Badge variant={invoice.status === "PAID" ? "success" : "neutral"}>{invoice.status}</Badge>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Download invoice ${invoice.invoiceNumber}`}
                    onClick={() => void saasBillingService.downloadInvoice(invoice.id).catch((error: unknown) =>
                      toast.error(error instanceof Error ? error.message : "Could not download invoice.")
                    )}
                  >
                    <Download className="h-4 w-4 text-[#075B55]" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-[#84918D]">No VYQORA invoices have been issued yet.</p>
        )}
        {overview?.payments.length ? (
          <div className="border-t border-[#EEF2EA] pt-3">
            <p className="mb-2 text-xs font-semibold text-[#202C2B]">Payment attempts</p>
            {overview.payments.map((payment) => (
              <div key={payment.id} className="flex justify-between gap-2 py-1 text-xs">
                <span className="text-[#84918D]">{formatDate(payment.createdAt)} · {payment.method ?? "Provider"}</span>
                <span>{formatINR(payment.amountPaise / 100)} · {payment.status}</span>
              </div>
            ))}
          </div>
        ) : null}
      </Card>
    </div>
  );
}
