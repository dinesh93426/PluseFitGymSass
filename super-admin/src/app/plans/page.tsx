"use client";

import { FormEvent, useState } from "react";
import { adminRequest } from "@/lib/api";
import { useAdminResource } from "@/hooks/use-admin-resource";
import { useAdminAuth } from "@/auth/admin-auth-provider";
import { useInAppDialog } from "@/components/in-app-dialog";
import {
  EmptyState,
  ErrorState,
  Field,
  PageHeader,
  Panel,
  PrimaryButton,
  SecondaryButton,
  TextInput,
  formatCurrency,
  formatNumber,
} from "@/components/admin-ui";

interface Plan {
  id: string;
  code: string;
  name: string;
  category: string | null;
  description: string | null;
  monthlyPriceInr: string | number;
  annualPriceInr: string | number;
  trialDays: number;
  trialEligible: boolean;
  maxBranches: number;
  maxMembers: number;
  maxStaff: number;
  maxWhatsappMessages: number;
  maxAiTokensPerMonth: number;
  storageGb: number;
  creditsIncluded: number;
  features: string[];
  entitlements: Record<string, boolean | number | string>;
  sortOrder: number;
  isPublic: boolean;
  isCustom: boolean;
  isActive: boolean;
}

interface PlanForm {
  code: string;
  name: string;
  category: string;
  description: string;
  monthlyPriceInr: string;
  annualPriceInr: string;
  trialDays: string;
  trialEligible: boolean;
  maxBranches: string;
  maxMembers: string;
  maxStaff: string;
  maxWhatsappMessages: string;
  maxAiTokensPerMonth: string;
  storageGb: string;
  creditsIncluded: string;
  features: string;
  sortOrder: string;
  isPublic: boolean;
  isCustom: boolean;
  isActive: boolean;
}

const emptyForm: PlanForm = {
  code: "", name: "", category: "", description: "", monthlyPriceInr: "0", annualPriceInr: "0",
  trialDays: "14", trialEligible: true, maxBranches: "1", maxMembers: "300",
  maxStaff: "5", maxWhatsappMessages: "0", maxAiTokensPerMonth: "0",
  storageGb: "10", creditsIncluded: "0", features: "", sortOrder: "0", isPublic: true, isCustom: false, isActive: true,
};

function toForm(plan: Plan): PlanForm {
  return {
    code: plan.code,
    name: plan.name,
    category: plan.category ?? "",
    description: plan.description ?? "",
    monthlyPriceInr: String(plan.monthlyPriceInr),
    annualPriceInr: String(plan.annualPriceInr),
    trialDays: String(plan.trialDays),
    trialEligible: plan.trialEligible,
    maxBranches: String(plan.maxBranches),
    maxMembers: String(plan.maxMembers),
    maxStaff: String(plan.maxStaff),
    maxWhatsappMessages: String(plan.maxWhatsappMessages),
    maxAiTokensPerMonth: String(plan.maxAiTokensPerMonth),
    storageGb: String(plan.storageGb),
    creditsIncluded: String(plan.creditsIncluded),
    features: plan.features.join("\n"),
    sortOrder: String(plan.sortOrder),
    isPublic: plan.isPublic,
    isCustom: plan.isCustom,
    isActive: plan.isActive,
  };
}

export default function PlansPage() {
  const dialog = useInAppDialog();
  const { user } = useAdminAuth();
  const canManagePlans = ["SUPER_ADMIN", "BILLING_ADMIN"].includes(user?.role ?? "");
  const { data: plans, loading, error: loadError, reload } = useAdminResource<Plan[]>("/admin/plans");
  const [selectedId, setSelectedId] = useState("");
  const [form, setForm] = useState<PlanForm>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const update = <K extends keyof PlanForm>(key: K, value: PlanForm[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    const payload = {
      ...(!selectedId ? { code: form.code.trim().toUpperCase() } : {}),
      name: form.name.trim(),
      category: form.category.trim() || undefined,
      description: form.description.trim() || undefined,
      monthlyPriceInr: Number(form.monthlyPriceInr),
      annualPriceInr: Number(form.annualPriceInr),
      trialDays: Number(form.trialDays),
      trialEligible: form.trialEligible,
      maxBranches: Number(form.maxBranches),
      maxMembers: Number(form.maxMembers),
      maxStaff: Number(form.maxStaff),
      maxWhatsappMessages: Number(form.maxWhatsappMessages),
      maxAiTokensPerMonth: Number(form.maxAiTokensPerMonth),
      storageGb: Number(form.storageGb),
      creditsIncluded: Number(form.creditsIncluded),
      features: form.features.split("\n").map((feature) => feature.trim()).filter(Boolean),
      entitlements: selectedId ? plans?.find((item) => item.id === selectedId)?.entitlements ?? {} : {},
      sortOrder: Number(form.sortOrder),
      isPublic: form.isPublic,
      isCustom: form.isCustom,
      isActive: form.isActive,
      currency: "INR",
    };

    try {
      if (selectedId) {
        await adminRequest(`/admin/plans/${selectedId}`, { method: "PATCH", body: payload });
      } else {
        await adminRequest("/admin/plans", { method: "POST", body: payload });
      }
      setNotice(selectedId ? "Plan configuration updated." : "Plan created.");
      setSelectedId("");
      setForm(emptyForm);
      await reload();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not save plan configuration.");
    } finally {
      setSaving(false);
    }
  };

  const duplicate = async (plan: Plan) => {
    const confirmed = await dialog.confirm({
      title: "Duplicate plan",
      message: `Duplicate "${plan.name}" as an inactive draft?`,
      confirmText: "Duplicate",
    });
    if (!confirmed) return;
    setError("");
    setNotice("");
    try {
      await adminRequest(`/admin/plans/${plan.id}/duplicate`, { method: "POST", body: {} });
      setNotice(`Created an inactive draft based on ${plan.name}.`);
      await reload();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not duplicate plan.");
    }
  };

  const archiveOrDelete = async (plan: Plan) => {
    const confirmed = await dialog.confirm({
      title: "Delete or archive plan",
      message: `Delete "${plan.name}" if unused, or archive it if customers/history depend on it?`,
      confirmText: "Delete / Archive",
      variant: "danger",
    });
    if (!confirmed) return;
    setError("");
    setNotice("");
    try {
      const result = await adminRequest<{ action: "DELETED" | "ARCHIVED" }>(`/admin/plans/${plan.id}`, { method: "DELETE" });
      setNotice(result.action === "DELETED" ? `${plan.name} was deleted.` : `${plan.name} was archived to preserve customer history.`);
      await reload();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not archive or delete plan.");
    }
  };

  return (
    <>
      <PageHeader title="Plans & limits" description="Configure plan pricing, trials, usage limits, and feature access for the shared subscription entitlement system." />
      {loadError && <div className="mb-4"><ErrorState message={loadError} onRetry={() => void reload()} /></div>}
      {error && <div className="mb-4"><ErrorState message={error} /></div>}
      {notice && <p className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">{notice}</p>}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.15fr)_minmax(360px,0.85fr)]">
        <Panel title="Configured plans" description="Changes are applied through the backend subscription plan records.">
          {loading ? <div className="p-8 text-sm text-[#718587]">Loading plans…</div> : !plans?.length ? <EmptyState>No plans have been configured.</EmptyState> : (
            <div className="divide-y">
              {plans.map((plan) => (
                <div key={plan.id} className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2"><h3 className="text-sm font-bold text-[#29494a]">{plan.name}</h3><span className="rounded-full bg-[#f0f7f5] px-2 py-1 text-[9px] font-semibold text-[#577976]">{plan.code}</span><span className={`rounded-full px-2 py-1 text-[9px] font-semibold ${plan.isActive ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>{plan.isActive ? "ACTIVE" : "INACTIVE"}</span></div>
                    <p className="mt-1 text-[10px] text-[#91a0a0]">{plan.category || "Uncategorized"}</p>
                    <p className="mt-1 text-xs text-[#829394]">{plan.description || "No description"}</p>
                    <p className="mt-2 text-xs font-medium text-[#466264]">{formatCurrency(Number(plan.monthlyPriceInr))} monthly · {formatCurrency(Number(plan.annualPriceInr))} annually</p>
                    <p className="mt-1 text-[10px] text-[#91a0a0]">{formatNumber(plan.maxBranches)} branches · {formatNumber(plan.maxMembers)} members · {formatNumber(plan.maxStaff)} staff · {formatNumber(plan.creditsIncluded)} credits / paid cycle · {plan.trialDays} trial days</p>
                  </div>
                  {canManagePlans && <div className="flex flex-wrap gap-2">
                    <SecondaryButton onClick={() => { setSelectedId(plan.id); setForm(toForm(plan)); setError(""); setNotice(""); }}>Edit</SecondaryButton>
                    <SecondaryButton onClick={() => void duplicate(plan)}>Duplicate</SecondaryButton>
                    <SecondaryButton onClick={() => void archiveOrDelete(plan)}>{plan.isActive ? "Archive / delete" : "Delete if unused"}</SecondaryButton>
                  </div>}
                </div>
              ))}
            </div>
          )}
        </Panel>

        {canManagePlans && <Panel title={selectedId ? "Edit plan" : "Create plan"} description="Use -1 for an unlimited numeric limit.">
          <form onSubmit={(event) => void submit(event)} className="grid gap-4 p-5 sm:grid-cols-2">
            {!selectedId && <Field label="Plan code"><TextInput required minLength={2} maxLength={40} value={form.code} onChange={(event) => update("code", event.target.value.toUpperCase())} placeholder="STARTER" /></Field>}
            <Field label="Plan name"><TextInput required value={form.name} onChange={(event) => update("name", event.target.value)} /></Field>
            <Field label="Plan category"><TextInput value={form.category} onChange={(event) => update("category", event.target.value)} placeholder="Standard, Growth, Enterprise…" /></Field>
            <Field label="Monthly price (INR)"><TextInput type="number" min={0} step="0.01" required value={form.monthlyPriceInr} onChange={(event) => update("monthlyPriceInr", event.target.value)} /></Field>
            <Field label="Annual price (INR)"><TextInput type="number" min={0} step="0.01" required value={form.annualPriceInr} onChange={(event) => update("annualPriceInr", event.target.value)} /></Field>
            <Field label="Trial duration (days)"><TextInput type="number" min={0} max={365} step={1} required value={form.trialDays} onChange={(event) => update("trialDays", event.target.value)} /></Field>
            <Field label="Maximum branches"><TextInput type="number" min={-1} step={1} required value={form.maxBranches} onChange={(event) => update("maxBranches", event.target.value)} /></Field>
            <Field label="Maximum members"><TextInput type="number" min={-1} step={1} required value={form.maxMembers} onChange={(event) => update("maxMembers", event.target.value)} /></Field>
            <Field label="Maximum staff"><TextInput type="number" min={-1} step={1} required value={form.maxStaff} onChange={(event) => update("maxStaff", event.target.value)} /></Field>
            <Field label="WhatsApp messages / month"><TextInput type="number" min={-1} step={1} required value={form.maxWhatsappMessages} onChange={(event) => update("maxWhatsappMessages", event.target.value)} /></Field>
            <Field label="AI tokens / month"><TextInput type="number" min={-1} step={1} required value={form.maxAiTokensPerMonth} onChange={(event) => update("maxAiTokensPerMonth", event.target.value)} /></Field>
            <Field label="Storage (GB)"><TextInput type="number" min={-1} step={1} required value={form.storageGb} onChange={(event) => update("storageGb", event.target.value)} /></Field>
            <Field label="Included credits per paid cycle"><TextInput type="number" min={0} step={1} required value={form.creditsIncluded} onChange={(event) => update("creditsIncluded", event.target.value)} /></Field>
            <Field label="Sort order"><TextInput type="number" step={1} value={form.sortOrder} onChange={(event) => update("sortOrder", event.target.value)} /></Field>
            <Field label="Description"><TextInput value={form.description} onChange={(event) => update("description", event.target.value)} /></Field>
            <div className="sm:col-span-2"><Field label="Feature codes (one per line)"><textarea rows={5} value={form.features} onChange={(event) => update("features", event.target.value)} className="w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#61b9ad] focus:ring-4 focus:ring-[#dff4ef]" placeholder={"MEMBER_MANAGEMENT\nATTENDANCE\nBASIC_REPORTS"} /></Field></div>
            <div className="flex flex-wrap gap-x-4 gap-y-2 sm:col-span-2 text-xs text-[#607779]">
              <label className="flex items-center gap-2"><input type="checkbox" checked={form.trialEligible} onChange={(event) => update("trialEligible", event.target.checked)} /> Trial eligible</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={form.isPublic} onChange={(event) => update("isPublic", event.target.checked)} /> Public plan</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={form.isCustom} onChange={(event) => update("isCustom", event.target.checked)} /> Custom plan</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={form.isActive} onChange={(event) => update("isActive", event.target.checked)} /> Active</label>
            </div>
            <div className="flex gap-2 sm:col-span-2">
              <PrimaryButton type="submit" disabled={saving}>{saving ? "Saving…" : selectedId ? "Save changes" : "Create plan"}</PrimaryButton>
              {selectedId && <SecondaryButton onClick={() => { setSelectedId(""); setForm(emptyForm); }}>Cancel edit</SecondaryButton>}
            </div>
          </form>
        </Panel>}
      </div>
    </>
  );
}
