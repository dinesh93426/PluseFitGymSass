"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { useAdminAuth } from "@/auth/admin-auth-provider";
import { useInAppDialog } from "@/components/in-app-dialog";
import { adminRequest } from "@/lib/api";
import {
  ErrorState,
  Field,
  PageHeader,
  Panel,
  PrimaryButton,
  SecondaryButton,
  SelectInput,
  TextInput,
} from "@/components/admin-ui";

interface PlanOption {
  id: string;
  name: string;
  code: string;
  isActive: boolean;
  maxBranches: number;
  maxMembers: number;
  maxStaff: number;
}

const featureOptions = [
  ["crm", "CRM and leads"],
  ["whatsappAutomation", "WhatsApp automation"],
  ["staffManagement", "Staff management"],
  ["workoutDiet", "Workout and diet"],
  ["aiAssistant", "AI assistant"],
  ["predictiveInsights", "Predictive insights"],
  ["advancedAnalytics", "Advanced analytics"],
  ["multiBranch", "Multi-branch management"],
  ["advancedAutomation", "Advanced automation"],
  ["dataExport", "Data export"],
] as const;

const localDate = (date: Date) => {
  const adjusted = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return adjusted.toISOString().slice(0, 10);
};

export default function NewOrganizationPage() {
  const dialog = useInAppDialog();
  const { user, loading: authLoading } = useAdminAuth();
  const [plans, setPlans] = useState<PlanOption[]>([]);
  const [loadingPlans, setLoadingPlans] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [featureOverrides, setFeatureOverrides] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (authLoading || user?.role !== "SUPER_ADMIN") return;
    let active = true;
    void adminRequest<PlanOption[]>("/admin/plans")
      .then((result) => {
        if (active) setPlans(result.filter((plan) => plan.isActive));
      })
      .catch((requestError) => {
        if (active) setError(requestError instanceof Error ? requestError.message : "Could not load plans.");
      })
      .finally(() => {
        if (active) setLoadingPlans(false);
      });
    return () => {
      active = false;
    };
  }, [authLoading, user?.role]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    const form = new FormData(event.currentTarget);
    const value = (key: string) => String(form.get(key) ?? "").trim();
    const selectedPlan = plans.find((plan) => plan.id === value("planId"));
    const summary = [
      `Gym: ${value("businessName")}`,
      `Owner: ${value("ownerFullName")} (${value("ownerEmail")})`,
      `Initial branch: ${value("initialBranchName")}`,
      `Plan: ${selectedPlan?.name ?? "Not selected"} · ${value("cycle")}`,
      `Subscription: ${value("subscriptionStatus")} · expires ${value("expiresAt")}`,
      `Branch/member/staff limits: ${value("maxBranches")} / ${value("maxMembers")} / ${value("maxStaff")}`,
      `Initial credits: ${value("initialCredits")}`,
      "A secure password-setup email will be requested after creation.",
    ].join("\n");
    const confirmed = await dialog.confirm({
      title: "Create gym customer",
      message: `Review customer setup:\n\n${summary}\n\nCreate this gym customer?`,
      confirmText: "Create customer",
    });
    if (!confirmed) return;

    const optional = (key: string) => value(key) || undefined;
    const numeric = (key: string) => Number(value(key));
    const optionalNumeric = (key: string) => (value(key) === "" ? undefined : numeric(key));
    setSaving(true);
    try {
      const result = await adminRequest<{ organization: { id: string; name: string }; invitationSent: boolean; invitationMessage: string }>(
        "/admin/organizations",
        {
          method: "POST",
          body: {
            ownerFullName: value("ownerFullName"),
            ownerEmail: value("ownerEmail"),
            ownerPhone: value("ownerPhone"),
            ownerAlternatePhone: optional("ownerAlternatePhone"),
            businessName: value("businessName"),
            legalName: optional("legalName"),
            businessType: optional("businessType"),
            businessEmail: value("businessEmail"),
            businessPhone: value("businessPhone"),
            businessAlternatePhone: optional("businessAlternatePhone"),
            website: optional("website"),
            logoUrl: optional("logoUrl"),
            address: value("address"),
            city: value("city"),
            state: optional("state"),
            country: value("country"),
            postalCode: optional("postalCode"),
            gstin: optional("gstin"),
            businessDescription: optional("businessDescription"),
            initialBranchName: value("initialBranchName"),
            initialBranchAddress: value("initialBranchAddress"),
            initialBranchCity: value("initialBranchCity"),
            initialBranchPhone: value("initialBranchPhone"),
            initialBranchManager: optional("initialBranchManager"),
            planId: value("planId"),
            cycle: value("cycle"),
            subscriptionStatus: value("subscriptionStatus"),
            startsAt: new Date(value("startsAt")).toISOString(),
            expiresAt: new Date(value("expiresAt")).toISOString(),
            trialDays: numeric("trialDays"),
            billingArrangement: value("billingArrangement"),
            internalNotes: optional("internalNotes"),
            maxBranches: optionalNumeric("maxBranches"),
            maxMembers: optionalNumeric("maxMembers"),
            maxStaff: optionalNumeric("maxStaff"),
            maxWhatsappMessages: optionalNumeric("maxWhatsappMessages"),
            maxAiTokensPerMonth: optionalNumeric("maxAiTokensPerMonth"),
            storageGb: optionalNumeric("storageGb"),
            featureOverrides,
            initialCredits: numeric("initialCredits"),
            creditExpiresAt: optional("creditExpiresAt")
              ? new Date(value("creditExpiresAt")).toISOString()
              : undefined,
          },
        }
      );
      setNotice(`${result.invitationMessage} Organization: ${result.organization.name}.`);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not create the gym customer.");
    } finally {
      setSaving(false);
    }
  }

  if (authLoading) return <div className="p-8 text-sm text-[#718587]">Checking admin access…</div>;
  if (user?.role !== "SUPER_ADMIN") {
    return <ErrorState message="Only a super administrator can provision gym organizations." />;
  }

  return (
    <>
      <PageHeader
        title="Add New Gym Customer"
        description="Provision a gym, its owner account, initial branch, subscription, limits, and credits together."
        action={<Link href="/organizations" className="text-xs font-semibold text-[#087c78] hover:underline">Back to organizations</Link>}
      />
      {error && <div className="mb-4"><ErrorState message={error} /></div>}
      {notice && <p className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">{notice}</p>}
      {loadingPlans ? <div className="p-8 text-sm text-[#718587]">Loading active plans…</div> : !plans.length ? (
        <ErrorState message="Create or activate a subscription plan before provisioning a customer." />
      ) : (
        <form onSubmit={(event) => void submit(event)} className="space-y-5">
          <Panel title="A · Gym owner information" description="A random unusable password is created; the owner receives a secure password-setup link.">
            <div className="grid gap-4 p-5 md:grid-cols-2">
              <Field label="Owner full name"><TextInput name="ownerFullName" required minLength={2} maxLength={120} /></Field>
              <Field label="Owner email"><TextInput name="ownerEmail" type="email" required maxLength={254} /></Field>
              <Field label="Mobile number"><TextInput name="ownerPhone" type="tel" required minLength={5} maxLength={24} /></Field>
              <Field label="Alternate contact number"><TextInput name="ownerAlternatePhone" type="tel" maxLength={24} /></Field>
            </div>
          </Panel>

          <Panel title="B · Gym business information">
            <div className="grid gap-4 p-5 md:grid-cols-2">
              <Field label="Gym / business name"><TextInput name="businessName" required minLength={2} maxLength={160} /></Field>
              <Field label="Legal name"><TextInput name="legalName" maxLength={160} /></Field>
              <Field label="Business type"><TextInput name="businessType" maxLength={80} placeholder="Fitness club, studio, etc." /></Field>
              <Field label="Business email"><TextInput name="businessEmail" type="email" required maxLength={254} /></Field>
              <Field label="Business phone"><TextInput name="businessPhone" type="tel" required maxLength={24} /></Field>
              <Field label="Alternate business phone"><TextInput name="businessAlternatePhone" type="tel" maxLength={24} /></Field>
              <Field label="Website"><TextInput name="website" type="url" /></Field>
              <Field label="Logo URL"><TextInput name="logoUrl" type="url" /></Field>
              <Field label="Address"><TextInput name="address" required maxLength={500} /></Field>
              <Field label="City"><TextInput name="city" required maxLength={100} /></Field>
              <Field label="State"><TextInput name="state" maxLength={100} /></Field>
              <Field label="Country"><TextInput name="country" defaultValue="India" required maxLength={100} /></Field>
              <Field label="PIN / postal code"><TextInput name="postalCode" maxLength={20} /></Field>
              <Field label="GSTIN"><TextInput name="gstin" maxLength={32} /></Field>
              <div className="md:col-span-2"><Field label="Business description"><textarea name="businessDescription" maxLength={2000} rows={3} className="w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#61b9ad] focus:ring-4 focus:ring-[#dff4ef]" /></Field></div>
            </div>
          </Panel>

          <Panel title="C · Initial branch">
            <div className="grid gap-4 p-5 md:grid-cols-2">
              <Field label="Branch name"><TextInput name="initialBranchName" required minLength={2} maxLength={120} /></Field>
              <Field label="Branch manager"><TextInput name="initialBranchManager" maxLength={120} /></Field>
              <Field label="Branch address"><TextInput name="initialBranchAddress" required maxLength={500} /></Field>
              <Field label="Branch city"><TextInput name="initialBranchCity" required maxLength={100} /></Field>
              <Field label="Branch contact number"><TextInput name="initialBranchPhone" type="tel" required maxLength={24} /></Field>
            </div>
          </Panel>

          <Panel title="D · Subscription and usage limits" description="A manually provisioned or complimentary subscription does not create a payment or mark an invoice paid. Use -1 for unlimited limits.">
            <div className="grid gap-4 p-5 md:grid-cols-2 xl:grid-cols-3">
              <Field label="Plan"><SelectInput name="planId" required defaultValue=""><option value="" disabled>Select a plan</option>{plans.map((plan) => <option key={plan.id} value={plan.id}>{plan.name} ({plan.code})</option>)}</SelectInput></Field>
              <Field label="Billing cycle"><SelectInput name="cycle" defaultValue="MONTHLY"><option value="MONTHLY">Monthly</option><option value="ANNUAL">Annual</option></SelectInput></Field>
              <Field label="Subscription status"><SelectInput name="subscriptionStatus" defaultValue="TRIALING">{["TRIALING", "ACTIVE", "PAST_DUE", "EXPIRED", "CANCELLED", "SUSPENDED"].map((item) => <option key={item} value={item}>{item}</option>)}</SelectInput></Field>
              <Field label="Billing arrangement"><SelectInput name="billingArrangement" defaultValue="MANUALLY_PROVISIONED"><option value="MANUALLY_PROVISIONED">Manually provisioned</option><option value="COMPLIMENTARY">Complimentary</option></SelectInput></Field>
              <Field label="Start date"><TextInput name="startsAt" type="date" required defaultValue={localDate(new Date())} /></Field>
              <Field label="Expiry / renewal date"><TextInput name="expiresAt" type="date" required defaultValue={localDate(new Date(new Date().getTime() + 30 * 86400000))} /></Field>
              <Field label="Trial duration (days)"><TextInput name="trialDays" type="number" min={0} max={365} defaultValue="14" required /></Field>
              <Field label="Maximum branches (blank uses plan limit)"><TextInput name="maxBranches" type="number" min={-1} placeholder={String(plans[0]?.maxBranches ?? 1)} /></Field>
              <Field label="Maximum active members (blank uses plan limit)"><TextInput name="maxMembers" type="number" min={-1} placeholder={String(plans[0]?.maxMembers ?? 300)} /></Field>
              <Field label="Maximum staff accounts (blank uses plan limit)"><TextInput name="maxStaff" type="number" min={-1} placeholder={String(plans[0]?.maxStaff ?? 5)} /></Field>
              <Field label="WhatsApp messages / month (blank uses plan)"><TextInput name="maxWhatsappMessages" type="number" min={-1} /></Field>
              <Field label="AI tokens / month (blank uses plan)"><TextInput name="maxAiTokensPerMonth" type="number" min={-1} /></Field>
              <Field label="Storage limit in GB (blank uses plan)"><TextInput name="storageGb" type="number" min={-1} /></Field>
              <Field label="Initial credits"><TextInput name="initialCredits" type="number" min={0} defaultValue="0" required /></Field>
              <Field label="Credit expiry (optional)"><TextInput name="creditExpiresAt" type="date" /></Field>
              <div className="md:col-span-2 xl:col-span-3">
                <Field label="Customer-specific feature overrides">
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {featureOptions.map(([key, label]) => (
                      <label key={key} className="flex items-center gap-2 text-xs text-[#607779]">
                        <input type="checkbox" checked={featureOverrides[key] ?? false} onChange={(event) => setFeatureOverrides((current) => ({ ...current, [key]: event.target.checked }))} />
                        {label}
                      </label>
                    ))}
                  </div>
                </Field>
              </div>
              <div className="md:col-span-2 xl:col-span-3"><Field label="Internal notes"><textarea name="internalNotes" maxLength={2000} rows={3} className="w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#61b9ad] focus:ring-4 focus:ring-[#dff4ef]" /></Field></div>
            </div>
          </Panel>
          <div className="flex justify-end gap-3">
            <Link href="/organizations"><SecondaryButton type="button">Cancel</SecondaryButton></Link>
            <PrimaryButton type="submit" disabled={saving}>{saving ? "Creating customer…" : "Review and create customer"}</PrimaryButton>
          </div>
        </form>
      )}
    </>
  );
}
