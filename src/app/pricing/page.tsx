"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, Dumbbell, HelpCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { saasBillingService, type SaasPlan } from "@/services/saas-billing.service";
import { formatINR } from "@/lib/format";
import { toast } from "sonner";

const FAQS = [
  {
    question: "Can I try FitBoat before paying?",
    answer: "Eligible new gym organizations receive the trial duration configured for their selected plan. Trial access and expiry are managed on the account.",
  },
  {
    question: "How is my gym's member billing handled?",
    answer: "FitBoat's subscription is billed to the gym owner. Member dues, payment collection, and gym invoices remain separate in the gym's own Payments and Invoices modules.",
  },
  {
    question: "Can I change plans later?",
    answer: "You can choose an available plan from Subscription & Billing. The payment provider must be configured by FitBoat before recurring checkout is available.",
  },
  {
    question: "Do you support multi-branch gyms?",
    answer: "Plan limits and multi-branch entitlements are configurable. Contact sales for an organization-specific enterprise configuration.",
  },
];

function priceOf(plan: SaasPlan, annual: boolean) {
  const amount = Number(annual ? plan.annualPriceInr : plan.monthlyPriceInr);
  return Number.isFinite(amount) ? amount : 0;
}

export default function PricingPage() {
  const [plans, setPlans] = useState<SaasPlan[]>([]);
  const [annual, setAnnual] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    saasBillingService
      .listPlans()
      .then(setPlans)
      .catch((error: unknown) => toast.error(error instanceof Error ? error.message : "Pricing is unavailable."))
      .finally(() => setLoading(false));
  }, []);

  const comparisonFeatures = useMemo(
    () => Array.from(new Set(plans.flatMap((plan) => plan.features ?? []))),
    [plans]
  );

  return (
    <main className="min-h-screen bg-[#F4F5E9] text-[#202C2B]">
      <header className="border-b border-[#E4EAE5] bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-4">
          <Link href="/" className="flex items-center gap-2 font-bold">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#075B55] text-white">
              <Dumbbell className="h-4 w-4" />
            </span>
            FitBoat
          </Link>
          <nav className="flex items-center gap-3">
            <Link href="/login" className="text-sm font-medium hover:text-[#075B55]">Sign in</Link>
            <Link href="/register">
              <Button size="sm">Start free trial</Button>
            </Link>
          </nav>
        </div>
      </header>

      <section className="mx-auto max-w-7xl px-5 pb-12 pt-16 text-center sm:pt-20">
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-[#075B55]">One platform for your gym</p>
        <h1 className="mx-auto mt-4 max-w-3xl text-4xl font-bold tracking-tight sm:text-5xl">
          Spend less time managing operations. More time growing your gym.
        </h1>
        <p className="mx-auto mt-5 max-w-2xl text-base leading-7 text-[#65736F]">
          Manage members, memberships, collections, attendance, leads, WhatsApp engagement, and business intelligence in FitBoat.
        </p>
        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <Link href="/register"><Button>Start your free trial <ArrowRight className="ml-1 h-4 w-4" /></Button></Link>
          <a href="mailto:sales@fitboat.in"><Button variant="outline">Contact sales</Button></a>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-5 pb-16">
        <div className="mb-6 flex flex-wrap items-center justify-center gap-3">
          <span className={!annual ? "text-sm font-semibold" : "text-sm text-[#84918D]"}>Monthly</span>
          <button
            type="button"
            role="switch"
            aria-checked={annual}
            aria-label="Toggle annual billing"
            onClick={() => setAnnual((value) => !value)}
            className={`relative h-6 w-11 rounded-full transition-colors ${annual ? "bg-[#075B55]" : "bg-[#BFCAC4]"}`}
          >
            <span className={`absolute top-1 h-4 w-4 rounded-full bg-white transition-transform ${annual ? "translate-x-6" : "translate-x-1"}`} />
          </button>
          <span className={annual ? "text-sm font-semibold" : "text-sm text-[#84918D]"}>Annual</span>
        </div>

        {loading ? (
          <div className="rounded-2xl border border-[#E4EAE5] bg-white p-8 text-center text-sm text-[#84918D]">Loading configured plans…</div>
        ) : plans.length === 0 ? (
          <div className="rounded-2xl border border-[#E4EAE5] bg-white p-8 text-center text-sm text-[#84918D]">Plans are being configured. Contact our team for details.</div>
        ) : (
          <div className="grid gap-4 md:grid-cols-3">
            {plans.map((plan) => {
              const amount = priceOf(plan, annual);
              return (
                <Card key={plan.id} className="flex flex-col border-[#DDE6DF]">
                  <CardHeader>
                    <CardTitle>{plan.name}</CardTitle>
                    <CardDescription>{plan.description}</CardDescription>
                    <div className="pt-3 text-3xl font-bold">
                      {amount > 0 ? formatINR(amount) : "Contact sales"}
                      {amount > 0 && <span className="text-sm font-normal text-[#84918D]"> / {annual ? "year" : "month"}</span>}
                    </div>
                    {plan.trialEligible && plan.trialDays > 0 && (
                      <p className="text-xs text-[#65736F]">{plan.trialDays}-day free trial for eligible organizations</p>
                    )}
                  </CardHeader>
                  <CardContent className="flex flex-1 flex-col justify-between gap-6">
                    <ul className="space-y-2.5 text-sm">
                      {(plan.features ?? []).map((feature) => (
                        <li key={feature} className="flex gap-2">
                          <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#27845C]" /> {feature}
                        </li>
                      ))}
                    </ul>
                    <Link href={plan.isCustom ? "mailto:sales@fitboat.in" : "/register"}>
                      <Button className="w-full" variant={plan.isCustom ? "outline" : "default"}>
                        {plan.isCustom ? "Contact sales" : "Start free trial"}
                      </Button>
                    </Link>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}

        {plans.length > 0 && (
          <Card className="mt-8 overflow-x-auto">
            <CardHeader>
              <CardTitle className="text-lg">Compare plan features</CardTitle>
              <CardDescription>Plan features and limits are maintained by FitBoat administrators.</CardDescription>
            </CardHeader>
            <CardContent>
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead>
                  <tr className="border-b border-[#E4EAE5]">
                    <th className="py-3 pr-4">Feature</th>
                    {plans.map((plan) => <th className="px-3 py-3" key={plan.id}>{plan.name}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {[
                    ...comparisonFeatures.map((feature) => ({
                      name: feature,
                      included: (plan: SaasPlan) => plan.features.includes(feature),
                    })),
                    { name: "Active members", included: (plan: SaasPlan) => plan.maxMembers < 0 ? "Unlimited" : plan.maxMembers.toLocaleString("en-IN") },
                    { name: "Branches", included: (plan: SaasPlan) => plan.maxBranches < 0 ? "Unlimited" : plan.maxBranches.toLocaleString("en-IN") },
                    { name: "Staff accounts", included: (plan: SaasPlan) => plan.maxStaff < 0 ? "Unlimited" : plan.maxStaff.toLocaleString("en-IN") },
                  ].map((row) => (
                    <tr key={row.name} className="border-b border-[#EEF2EA] last:border-0">
                      <td className="py-3 pr-4 font-medium">{row.name}</td>
                      {plans.map((plan) => {
                        const value = row.included(plan);
                        return (
                          <td className="px-3 py-3 text-[#65736F]" key={plan.id}>
                            {value === true ? <Check className="h-4 w-4 text-[#27845C]" /> : value === false ? "—" : value}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        )}
      </section>

      <section className="mx-auto max-w-4xl px-5 pb-20">
        <h2 className="mb-5 text-center text-2xl font-bold">Frequently asked questions</h2>
        <div className="space-y-3">
          {FAQS.map((faq) => (
            <Card key={faq.question}>
              <CardContent className="flex gap-3 p-5">
                <HelpCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#075B55]" />
                <div>
                  <h3 className="text-sm font-semibold">{faq.question}</h3>
                  <p className="mt-1 text-sm leading-6 text-[#65736F]">{faq.answer}</p>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
        <p className="mt-6 text-center text-sm text-[#65736F]">
          Need a custom configuration? <a className="font-semibold text-[#075B55] underline" href="mailto:sales@fitboat.in">Talk to the FitBoat sales team</a>.
        </p>
      </section>
    </main>
  );
}
