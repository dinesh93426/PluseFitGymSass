"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Circle, SkipForward, Save, Rocket, ArrowRight, ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { OnboardingStateResponse, platformService } from "@/services/platform.service";

export default function OnboardingPage() {
  const [data, setData] = useState<OnboardingStateResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [activeStep, setActiveStep] = useState(3);

  const [orgForm, setOrgForm] = useState({
    name: "",
    legalName: "",
    tagline: "",
    website: "",
    email: "",
    phone: "",
    address: "",
    city: "",
    state: "",
    country: "India",
    logoUrl: "",
    brandColor: "#075B55",
    currency: "INR",
    timezone: "Asia/Kolkata",
    locale: "en-IN",
    gstin: "",
  });

  const [taxForm, setTaxForm] = useState({
    gstEnabled: true,
    defaultTaxRatePct: 18,
    defaultTaxMode: "EXCLUSIVE" as "EXCLUSIVE" | "INCLUSIVE",
    invoicePrefix: "INV",
    receiptPrefix: "RCP",
    refundPrefix: "RFN",
    allowOverpaymentAdvance: false,
  });

  async function loadOnboarding() {
    setLoading(true);
    try {
      const res = await platformService.getOnboardingState();
      setData(res);
      setActiveStep(Math.min(14, Math.max(1, res.onboardingStep || 3)));
      setOrgForm({
        name: res.organization.name ?? "",
        legalName: res.organization.legalName ?? "",
        tagline: res.organization.tagline ?? "",
        website: res.organization.website ?? "",
        email: res.organization.email ?? "",
        phone: res.organization.phone ?? "",
        address: res.organization.address ?? "",
        city: res.organization.city ?? "",
        state: res.organization.state ?? "",
        country: res.organization.country ?? "India",
        logoUrl: res.organization.logoUrl ?? "",
        brandColor: res.organization.brandColor ?? "#075B55",
        currency: res.organization.currency ?? "INR",
        timezone: res.organization.timezone ?? "Asia/Kolkata",
        locale: res.organization.locale ?? "en-IN",
        gstin: res.organization.gstin ?? "",
      });
      if (res.taxSettings) {
        setTaxForm({
          gstEnabled: res.taxSettings.gstEnabled,
          defaultTaxRatePct: Number(res.taxSettings.defaultTaxRatePct ?? 18),
          defaultTaxMode: res.taxSettings.defaultTaxMode ?? "EXCLUSIVE",
          invoicePrefix: res.taxSettings.invoicePrefix ?? "INV",
          receiptPrefix: res.taxSettings.receiptPrefix ?? "RCP",
          refundPrefix: res.taxSettings.refundPrefix ?? "RFN",
          allowOverpaymentAdvance: res.taxSettings.allowOverpaymentAdvance ?? false,
        });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load onboarding state");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void Promise.resolve().then(loadOnboarding);
  }, []);

  async function handleSaveProgress(options?: { nextStep?: number; markCompleted?: boolean; markSkipped?: boolean }) {
    setSaving(true);
    try {
      const nextStep = options?.nextStep ?? activeStep;
      await platformService.saveOnboardingProgress({
        currentStep: nextStep,
        completedSteps: options?.markCompleted ? [activeStep] : [],
        skippedSteps: options?.markSkipped ? [activeStep] : [],
        organization: {
          ...orgForm,
          tagline: orgForm.tagline || null,
          website: orgForm.website || null,
          logoUrl: orgForm.logoUrl || null,
          gstin: orgForm.gstin || null,
        },
        taxSettings: {
          ...taxForm,
          gstin: orgForm.gstin || null,
          legalName: orgForm.legalName || null,
          state: orgForm.state || null,
        },
      });
      toast.success("Onboarding progress saved. You can resume anytime.");
      setActiveStep(nextStep);
      await loadOnboarding();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save onboarding progress");
    } finally {
      setSaving(false);
    }
  }

  async function handleCompleteOnboarding() {
    setSaving(true);
    try {
      await platformService.completeOnboarding();
      toast.success("Congratulations! Your gym onboarding is complete.");
      await loadOnboarding();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to complete onboarding");
    } finally {
      setSaving(false);
    }
  }

  if (loading || !data) {
    return (
      <div className="space-y-6">
        <PageHeader title="Gym Onboarding" description="Loading your 14-step gym setup checklist..." />
        <Card className="p-8 border-[#E4EAE5]">
          <div className="h-6 w-48 animate-pulse rounded bg-[#DCECE5]" />
          <div className="mt-4 h-32 animate-pulse rounded bg-[#EEF2EA]" />
        </Card>
      </div>
    );
  }

  const currentStepMeta = data.steps.find((s) => s.step === activeStep) ?? data.steps[0];

  return (
    <div className="space-y-6">
      <PageHeader
        title="First Gym Onboarding"
        description="Complete your 14-step setup to launch with accurate billing, branches, WhatsApp, and member records."
        actions={
          <div className="flex items-center gap-2">
            <Badge variant={data.onboardingCompleted ? "success" : "warning"}>
              {data.onboardingCompleted ? "Onboarding Complete" : `${data.progressPct}% Complete`}
            </Badge>
            <Button
              variant="outline"
              size="sm"
              disabled={saving}
              onClick={() => void handleSaveProgress()}
            >
              <Save className="mr-1.5 h-4 w-4" />
              Save & Resume Later
            </Button>
          </div>
        }
      />

      {/* Progress Bar */}
      <Card className="border-[#E4EAE5] p-4">
        <div className="flex items-center justify-between text-xs font-medium text-[#202C2B]">
          <span>Overall Setup Progress</span>
          <span>{data.progressPct}%</span>
        </div>
        <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-[#EEF2EA]">
          <div
            className="h-full rounded-full bg-[#075B55] transition-all"
            style={{ width: `${data.progressPct}%` }}
          />
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Stepper Sidebar */}
        <Card className="border-[#E4EAE5] lg:col-span-4">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">14-Step Setup Checklist</CardTitle>
            <CardDescription>Click any step to review or update</CardDescription>
          </CardHeader>
          <CardContent className="space-y-1.5">
            {data.steps.map((s) => {
              const isActive = s.step === activeStep;
              return (
                <button
                  key={s.step}
                  type="button"
                  onClick={() => setActiveStep(s.step)}
                  className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs transition ${
                    isActive
                      ? "bg-[#E8F3EF] font-semibold text-[#075B55]"
                      : "hover:bg-[#F4F5E9] text-[#202C2B]"
                  }`}
                >
                  <span className="flex items-center gap-2">
                    {s.status === "completed" ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                    ) : s.status === "skipped" ? (
                      <SkipForward className="h-4 w-4 text-amber-600 shrink-0" />
                    ) : (
                      <Circle className="h-4 w-4 text-[#84918D] shrink-0" />
                    )}
                    <span>
                      {s.step}. {s.title}
                    </span>
                  </span>
                </button>
              );
            })}
          </CardContent>
        </Card>

        {/* Active Step Form */}
        <Card className="border-[#E4EAE5] lg:col-span-8">
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <Badge variant="neutral" className="mb-1">
                  Step {currentStepMeta?.step} of 14
                </Badge>
                <CardTitle>{currentStepMeta?.title}</CardTitle>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-5">
            {(activeStep === 1 || activeStep === 2) && (
              <div className="rounded-xl bg-[#EEF2EA] p-4 text-sm text-[#202C2B] space-y-2">
                <p className="font-semibold">Account & Organization Initialized</p>
                <p className="text-xs text-[#84918D]">
                  Organization ID: <span className="font-mono">{data.organizationId}</span>
                </p>
                <p className="text-xs text-[#84918D]">
                  Your owner account and isolated tenant workspace are active.
                </p>
              </div>
            )}

            {activeStep === 3 && (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Gym Display Name</Label>
                  <Input
                    value={orgForm.name}
                    onChange={(e) => setOrgForm({ ...orgForm, name: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Legal Entity Name</Label>
                  <Input
                    value={orgForm.legalName}
                    onChange={(e) => setOrgForm({ ...orgForm, legalName: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Tagline</Label>
                  <Input
                    value={orgForm.tagline}
                    onChange={(e) => setOrgForm({ ...orgForm, tagline: e.target.value })}
                    placeholder="e.g. Strength & Conditioning Studio"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Website</Label>
                  <Input
                    value={orgForm.website}
                    onChange={(e) => setOrgForm({ ...orgForm, website: e.target.value })}
                    placeholder="https://yourgym.com"
                  />
                </div>
              </div>
            )}

            {activeStep === 4 && (
              <div className="space-y-4">
                <p className="text-sm text-[#84918D]">
                  You currently have <strong>{data.metrics.branchesCount}</strong> branch(es) configured.
                </p>
                <div className="space-y-2">
                  {data.branches.map((b) => (
                    <div key={b.id} className="flex items-center justify-between rounded-lg border border-[#E4EAE5] p-3 text-sm">
                      <div>
                        <p className="font-medium text-[#202C2B]">{b.name} ({b.code})</p>
                        <p className="text-xs text-[#84918D]">{b.city || "No city set"} · {b.phone || "No phone"}</p>
                      </div>
                      <Badge variant="success">{b.status}</Badge>
                    </div>
                  ))}
                </div>
                <Link href="/settings/branches">
                  <Button variant="outline" size="sm">Manage or Add Branches</Button>
                </Link>
              </div>
            )}

            {activeStep === 5 && (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Business Email</Label>
                  <Input
                    value={orgForm.email}
                    onChange={(e) => setOrgForm({ ...orgForm, email: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Business Phone</Label>
                  <Input
                    value={orgForm.phone}
                    onChange={(e) => setOrgForm({ ...orgForm, phone: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label>Address</Label>
                  <Input
                    value={orgForm.address}
                    onChange={(e) => setOrgForm({ ...orgForm, address: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>City</Label>
                  <Input
                    value={orgForm.city}
                    onChange={(e) => setOrgForm({ ...orgForm, city: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>State</Label>
                  <Input
                    value={orgForm.state}
                    onChange={(e) => setOrgForm({ ...orgForm, state: e.target.value })}
                  />
                </div>
              </div>
            )}

            {activeStep === 6 && (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Logo URL (HTTPS)</Label>
                  <Input
                    value={orgForm.logoUrl}
                    onChange={(e) => setOrgForm({ ...orgForm, logoUrl: e.target.value })}
                    placeholder="https://cdn.yourgym.com/logo.png"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Brand Accent Color</Label>
                  <div className="flex items-center gap-2">
                    <Input
                      value={orgForm.brandColor}
                      onChange={(e) => setOrgForm({ ...orgForm, brandColor: e.target.value })}
                    />
                    <span
                      className="h-9 w-9 shrink-0 rounded-md border border-[#E4EAE5]"
                      style={{ backgroundColor: orgForm.brandColor }}
                    />
                  </div>
                </div>
              </div>
            )}

            {activeStep === 7 && (
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label>Currency</Label>
                  <Input
                    value={orgForm.currency}
                    onChange={(e) => setOrgForm({ ...orgForm, currency: e.target.value.toUpperCase() })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Timezone</Label>
                  <Input
                    value={orgForm.timezone}
                    onChange={(e) => setOrgForm({ ...orgForm, timezone: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Locale</Label>
                  <Input
                    value={orgForm.locale}
                    onChange={(e) => setOrgForm({ ...orgForm, locale: e.target.value })}
                  />
                </div>
              </div>
            )}

            {activeStep === 8 && (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>GSTIN</Label>
                  <Input
                    value={orgForm.gstin}
                    onChange={(e) => setOrgForm({ ...orgForm, gstin: e.target.value.toUpperCase() })}
                    placeholder="29ABCDE1234F1Z5"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Default GST Rate (%)</Label>
                  <Input
                    type="number"
                    value={taxForm.defaultTaxRatePct}
                    onChange={(e) => setTaxForm({ ...taxForm, defaultTaxRatePct: Number(e.target.value) })}
                  />
                </div>
                <div className="flex items-center gap-3 sm:col-span-2">
                  <input
                    id="gstEnabled"
                    type="checkbox"
                    checked={taxForm.gstEnabled}
                    onChange={(e) => setTaxForm({ ...taxForm, gstEnabled: e.target.checked })}
                  />
                  <Label htmlFor="gstEnabled">Enable GST calculation on membership invoices</Label>
                </div>
              </div>
            )}

            {activeStep === 9 && (
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label>Invoice Prefix</Label>
                  <Input
                    value={taxForm.invoicePrefix}
                    onChange={(e) => setTaxForm({ ...taxForm, invoicePrefix: e.target.value.toUpperCase() })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Receipt Prefix</Label>
                  <Input
                    value={taxForm.receiptPrefix}
                    onChange={(e) => setTaxForm({ ...taxForm, receiptPrefix: e.target.value.toUpperCase() })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Refund Prefix</Label>
                  <Input
                    value={taxForm.refundPrefix}
                    onChange={(e) => setTaxForm({ ...taxForm, refundPrefix: e.target.value.toUpperCase() })}
                  />
                </div>
              </div>
            )}

            {activeStep === 10 && (
              <div className="space-y-3">
                <p className="text-sm text-[#84918D]">
                  Active membership plans: <strong>{data.metrics.plansCount}</strong>
                </p>
                <div className="flex flex-wrap gap-2">
                  <Link href="/memberships">
                    <Button variant="outline" size="sm">Create Membership Plans</Button>
                  </Link>
                  <Link href="/imports">
                    <Button variant="outline" size="sm">Import Plans via CSV</Button>
                  </Link>
                </div>
              </div>
            )}

            {activeStep === 11 && (
              <div className="space-y-3">
                <p className="text-sm text-[#84918D]">
                  Team & staff records: <strong>{data.metrics.staffCount}</strong>
                </p>
                <div className="flex flex-wrap gap-2">
                  <Link href="/settings/users">
                    <Button variant="outline" size="sm">Invite Staff & Users</Button>
                  </Link>
                  <Link href="/trainers">
                    <Button variant="outline" size="sm">Add Trainers</Button>
                  </Link>
                </div>
              </div>
            )}

            {activeStep === 12 && (
              <div className="space-y-3">
                <p className="text-sm text-[#84918D]">
                  WhatsApp Connection Status: <Badge variant="neutral">{data.metrics.whatsappStatus}</Badge>
                </p>
                <Link href="/whatsapp">
                  <Button variant="outline" size="sm">Configure Meta WhatsApp Cloud API</Button>
                </Link>
              </div>
            )}

            {activeStep === 13 && (
              <div className="space-y-3">
                <p className="text-sm text-[#84918D]">
                  Imported/created members: <strong>{data.metrics.membersCount}</strong>
                </p>
                <div className="flex flex-wrap gap-2">
                  <Link href="/imports">
                    <Button variant="outline" size="sm">Open CSV Data Importer</Button>
                  </Link>
                  <Link href="/members/new">
                    <Button variant="outline" size="sm">Add First Member Manually</Button>
                  </Link>
                </div>
              </div>
            )}

            {activeStep === 14 && (
              <div className="space-y-4">
                <div className="rounded-xl bg-[#E8F3EF] p-4 text-sm text-[#075B55]">
                  <p className="font-semibold flex items-center gap-2">
                    <Rocket className="h-4 w-4" />
                    Ready to Launch Your Gym on FitBoat
                  </p>
                  <p className="mt-1 text-xs">
                    Branches: {data.metrics.branchesCount} · Plans: {data.metrics.plansCount} · Staff:{" "}
                    {data.metrics.staffCount} · Members: {data.metrics.membersCount}
                  </p>
                </div>
                <Button
                  className="bg-[#075B55] text-white hover:bg-[#064A45]"
                  disabled={saving}
                  onClick={() => void handleCompleteOnboarding()}
                >
                  {data.onboardingCompleted ? "Re-confirm Onboarding Complete" : "Complete Onboarding"}
                </Button>
              </div>
            )}

            {/* Navigation Footer */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EEF2EA] pt-4">
              <Button
                variant="outline"
                size="sm"
                disabled={activeStep <= 1 || saving}
                onClick={() => setActiveStep((s) => Math.max(1, s - 1))}
              >
                <ArrowLeft className="mr-1.5 h-4 w-4" />
                Previous
              </Button>
              <div className="flex items-center gap-2">
                {activeStep >= 10 && activeStep <= 13 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={saving}
                    onClick={() =>
                      void handleSaveProgress({
                        nextStep: Math.min(14, activeStep + 1),
                        markSkipped: true,
                      })
                    }
                  >
                    Skip for now
                  </Button>
                )}
                {activeStep < 14 && (
                  <Button
                    size="sm"
                    className="bg-[#075B55] text-white hover:bg-[#064A45]"
                    disabled={saving}
                    onClick={() =>
                      void handleSaveProgress({
                        nextStep: Math.min(14, activeStep + 1),
                        markCompleted: true,
                      })
                    }
                  >
                    Save & Continue
                    <ArrowRight className="ml-1.5 h-4 w-4" />
                  </Button>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
