"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { MessageCircle } from "lucide-react";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { adminRequest } from "@/lib/api";
import { useAdminAuth } from "@/auth/admin-auth-provider";
import { useInAppDialog } from "@/components/in-app-dialog";
import {
  DataTable,
  ErrorState,
  Field,
  MetricCard,
  PageHeader,
  Panel,
  PrimaryButton,
  SecondaryButton,
  StatusBadge,
  TableCell,
  TableHead,
  TextInput,
  formatDate,
  formatNumber,
} from "@/components/admin-ui";

interface OrganizationDetail {
  organization: {
    id: string;
    name: string;
    legalName: string | null;
    email: string;
    phone: string | null;
    website: string | null;
    alternatePhone: string | null;
    address: string | null;
    city: string | null;
    state: string | null;
    country: string | null;
    postalCode: string | null;
    gstin: string | null;
    businessType: string | null;
    businessDescription: string | null;
    status: string;
    suspendedReason: string | null;
    createdAt: string;
    onboardingCompleted: boolean;
  };
  branches: Array<{ id: string; name: string; city: string | null; status: string; managerName: string | null; memberCount: number }>;
  staffAccounts: Array<{ id: string; fullName: string; email: string; phone: string | null; status: string; roles: Array<{ name: string }> }>;
  memberCount: number;
  staffCount: number;
  subscription: {
    id: string;
    status: string;
    cycle: string;
    startedAt: string | null;
    nextBillingAt: string | null;
    expiresAt: string | null;
    trialStart: string | null;
    trialEnd: string | null;
    overrideLimits: unknown;
    subscriptionPlan: { name: string; maxBranches: number; maxMembers: number; maxStaff: number };
  } | null;
  subscriptionHistory: Array<{ id: string; status: string; cycle: string; createdAt: string; nextBillingAt: string | null; subscriptionPlan: { name: string } }>;
  credits: { balance: number; totalAllocated: number; totalConsumed: number; transactions: Array<{ id: string; type: string; amount: number; reason: string; createdAt: string }> };
  activity: Array<{ id: string; action: string; targetType: string; targetId: string | null; createdAt: string }>;
}

export default function OrganizationDetailPage() {
  const dialog = useInAppDialog();
  const { id } = useParams<{ id: string }>();
  const { user } = useAdminAuth();
  const canManageOrganization = ["SUPER_ADMIN", "OPERATIONS_ADMIN", "SUPPORT_ADMIN"].includes(user?.role ?? "");
  const canManageBranches = ["SUPER_ADMIN", "OPERATIONS_ADMIN"].includes(user?.role ?? "");
  const [detail, setDetail] = useState<OrganizationDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [actionNotice, setActionNotice] = useState("");
  const [reason, setReason] = useState("");
  const [branchLimit, setBranchLimit] = useState("");
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await adminRequest<OrganizationDetail>(`/admin/organizations/${id}`);
      setDetail(response);
      const overrides = response.subscription?.overrideLimits;
      const maxBranches = overrides && typeof overrides === "object" && "maxBranches" in overrides
        ? (overrides as { maxBranches: number }).maxBranches
        : response.subscription?.subscriptionPlan.maxBranches;
      setBranchLimit(maxBranches === undefined ? "" : String(maxBranches));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not load organization details.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const updateStatus = async (status: "ACTIVE" | "SUSPENDED") => {
    if (!detail) return;
    const action = status === "SUSPENDED" ? "Suspend" : "Reactivate";
    const confirmed = await dialog.confirm({
      title: `${action} gym`,
      message: `${action} ${detail.organization.name}? This changes organization account access only, not its billing status.`,
      confirmText: action,
      variant: status === "SUSPENDED" ? "danger" : "default",
    });
    if (!confirmed) return;
    const why = await dialog.prompt({
      title: `${action} reason`,
      message: `Enter the reason to ${action.toLowerCase()} this gym account (at least 5 characters):`,
      placeholder: "Enter reason…",
      confirmText: action,
      minLength: 5,
    });
    if (!why) return;
    setSaving(true);
    setActionError("");
    try {
      await adminRequest(`/admin/organizations/${id}/status`, { method: "PATCH", body: { status, reason: why.trim() } });
      await load();
    } catch (requestError) {
      setActionError(requestError instanceof Error ? requestError.message : "Could not update account status.");
    } finally {
      setSaving(false);
    }
  };

  const updateLimit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!detail) return;
    setActionError("");
    setSaving(true);
    try {
      await adminRequest(`/admin/organizations/${id}/branch-limit`, {
        method: "PATCH",
        body: { maxBranches: Number(branchLimit), reason },
      });
      setReason("");
      await load();
    } catch (requestError) {
      setActionError(requestError instanceof Error ? requestError.message : "Could not update the branch limit.");
    } finally {
      setSaving(false);
    }
  };

  const saveCustomerEdit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (key: string) => String(form.get(key) ?? "").trim();
    setSaving(true);
    setActionError("");
    try {
      await adminRequest(`/admin/organizations/${id}`, {
        method: "PATCH",
        body: {
          businessName: value("businessName"),
          businessEmail: value("businessEmail"),
          businessPhone: value("businessPhone"),
          website: value("website") || null,
          address: value("address") || null,
          city: value("city") || null,
          state: value("state") || null,
          country: value("country") || null,
          postalCode: value("postalCode") || null,
          gstin: value("gstin") || null,
          businessType: value("businessType") || null,
          businessDescription: value("businessDescription") || null,
        },
      });
      setEditing(false);
      await load();
    } catch (requestError) {
      setActionError(requestError instanceof Error ? requestError.message : "Could not update customer.");
    } finally {
      setSaving(false);
    }
  };

  const sendPasswordReset = async () => {
    if (!detail) return;
    const confirmed = await dialog.confirm({
      title: "Send password reset",
      message: `Send a secure password reset link to ${detail.organization.name}'s owner?`,
      confirmText: "Send reset link",
    });
    if (!confirmed) return;
    setSaving(true);
    setActionError("");
    try {
      await adminRequest(`/admin/organizations/${id}/password-reset`, { method: "POST", body: {} });
      await load();
    } catch (requestError) {
      setActionError(requestError instanceof Error ? requestError.message : "Could not send the password reset.");
    } finally {
      setSaving(false);
    }
  };

  const setTemporaryPassword = async () => {
    if (!detail) return;
    setActionError("");
    setActionNotice("");
    const password = await dialog.prompt({
      title: "Set temporary password",
      message: "Enter a temporary password (minimum 8 characters):",
      placeholder: "Minimum 8 characters",
      inputType: "password",
      minLength: 8,
      confirmText: "Continue",
    });
    if (password === null) return;
    const trimmed = password.trim();
    const confirmed = await dialog.confirm({
      title: "Confirm temporary password",
      message: "Set this temporary password, force a password change, and revoke all owner sessions?",
      confirmText: "Set password",
      variant: "danger",
    });
    if (!confirmed) return;
    setSaving(true);
    try {
      const result = await adminRequest<{ email?: string; fullName?: string }>(
        `/admin/organizations/${id}/temporary-password`,
        {
          method: "POST",
          body: { password: trimmed, forcePasswordChange: true },
        }
      );
      setActionNotice(
        `Temporary password updated${result.email ? ` for ${result.email}` : ""}. All existing owner sessions were revoked.`
      );
      await load();
    } catch (requestError) {
      setActionError(requestError instanceof Error ? requestError.message : "Could not set the temporary password.");
    } finally {
      setSaving(false);
    }
  };

  const archiveOrganization = async () => {
    if (!detail) return;
    const why = await dialog.prompt({
      title: "Archive gym",
      message: "Enter an archive reason (at least 5 characters):",
      placeholder: "Archive reason…",
      minLength: 5,
      confirmText: "Continue",
    });
    if (!why) return;
    const confirmed = await dialog.confirm({
      title: "Confirm archive",
      message: `Archive ${detail.organization.name}? Access will be disabled while records are retained.`,
      confirmText: "Archive gym",
      variant: "danger",
    });
    if (!confirmed) return;
    setSaving(true);
    setActionError("");
    try {
      await adminRequest(`/admin/organizations/${id}/archive`, { method: "PATCH", body: { reason: why.trim() } });
      await load();
    } catch (requestError) {
      setActionError(requestError instanceof Error ? requestError.message : "Could not archive the gym.");
    } finally {
      setSaving(false);
    }
  };

  const permanentlyDeleteOrganization = async () => {
    if (!detail) return;
    setSaving(true);
    setActionError("");
    try {
      const preview = await adminRequest<{
        organization: { name: string };
        dependencies: Record<string, number>;
        eligible: boolean;
      }>(`/admin/organizations/${id}/deletion-preview`);
      const dependencyText = Object.entries(preview.dependencies)
        .filter(([, count]) => count > 0)
        .map(([key, count]) => `${key}: ${count}`)
        .join(", ");
      const promptMessage = preview.eligible
        ? `Type "${preview.organization.name}" to permanently delete this organization.`
        : `This gym has retained records (${dependencyText}). Type "${preview.organization.name}" to permanently delete this organization and all its data.`;
      const confirmation = await dialog.prompt({
        title: "Permanently delete organization",
        message: promptMessage,
        placeholder: preview.organization.name,
        confirmText: "Permanently delete",
      });
      if (confirmation !== preview.organization.name) return;
      await adminRequest(`/admin/organizations/${id}`, {
        method: "DELETE",
        body: { confirmName: confirmation, force: !preview.eligible },
      });
      window.location.assign("/organizations");
    } catch (requestError) {
      setActionError(requestError instanceof Error ? requestError.message : "Could not delete the gym.");
    } finally {
      setSaving(false);
    }
  };

  const sendRenewalWhatsApp = () => {
    if (!detail) return;
    setActionError("");
    const rawPhone =
      detail.organization.phone ||
      detail.organization.alternatePhone ||
      detail.staffAccounts.find((s) => s.phone)?.phone ||
      "";
    const digitsOnly = rawPhone.replace(/\D/g, "");
    const normalized = digitsOnly.length === 10 ? `91${digitsOnly}` : digitsOnly;
    if (normalized.length < 10) {
      setActionError("No valid phone number is configured for this gym owner.");
      return;
    }

    const planName = detail.subscription?.subscriptionPlan.name ?? "VYQORA Plan";
    const renewalDate = formatDate(detail.subscription?.nextBillingAt ?? detail.subscription?.trialEnd);
    const message = [
      `Hello ${detail.organization.name},`,
      "",
      `This is a renewal reminder for your VYQORA (${planName}) subscription.`,
      detail.subscription ? `Status: ${detail.subscription.status} (${detail.subscription.cycle})` : null,
      renewalDate !== "—" ? `Renewal / Trial End Date: ${renewalDate}` : null,
      "",
      "Please complete your renewal to continue using VYQORA without interruption.",
    ]
      .filter((line): line is string => line !== null)
      .join("\n");

    const url = `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
    window.open(url, "_blank", "noopener,noreferrer");
  };

  if (loading) return <div className="py-12 text-sm text-[#718587]">Loading organization details…</div>;
  if (error || !detail) return <ErrorState message={error || "Organization not found."} onRetry={() => void load()} />;
  const { organization, subscription, credits } = detail;

  return (
    <>
      <PageHeader
        title={organization.name}
        description={`Organization profile · registered ${formatDate(organization.createdAt)}`}
        action={canManageOrganization ? (
          <div className="flex flex-wrap justify-end gap-2">
            <PrimaryButton onClick={sendRenewalWhatsApp}>
              <MessageCircle className="h-4 w-4" />
              Send renewal message
            </PrimaryButton>
            <SecondaryButton onClick={() => void sendPasswordReset()}>Send reset link</SecondaryButton>
            <SecondaryButton onClick={() => void setTemporaryPassword()}>Set temporary password</SecondaryButton>
            {organization.status === "SUSPENDED"
              ? <PrimaryButton onClick={() => void updateStatus("ACTIVE")}>Reactivate gym</PrimaryButton>
              : <SecondaryButton onClick={() => void updateStatus("SUSPENDED")}>Suspend gym</SecondaryButton>}
            <SecondaryButton onClick={() => void archiveOrganization()}>Archive</SecondaryButton>
            <SecondaryButton onClick={() => void permanentlyDeleteOrganization()}>Permanently delete</SecondaryButton>
          </div>
        ) : undefined}
      />
      {actionError && <div className="mb-4"><ErrorState message={actionError} /></div>}
      {actionNotice && <p className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">{actionNotice}</p>}
      <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Gym members" value={formatNumber(detail.memberCount)} note="Across all active and inactive branches" icon={<span className="text-sm font-bold">M</span>} />
        <MetricCard label="Branches" value={formatNumber(detail.branches.length)} note={`Plan limit: ${subscription?.subscriptionPlan.maxBranches ?? "Not set"}`} icon={<span className="text-sm font-bold">B</span>} tone="blue" />
        <MetricCard label="Staff accounts" value={formatNumber(detail.staffCount)} note={`${detail.staffAccounts.length} account records`} icon={<span className="text-sm font-bold">S</span>} tone="mint" />
        <MetricCard label="Available credits" value={formatNumber(credits.balance)} note={`${formatNumber(credits.totalConsumed)} consumed`} icon={<span className="text-sm font-bold">C</span>} tone="amber" />
      </div>
      <div className="grid gap-5 xl:grid-cols-[1.1fr_0.9fr]">
        <div className="space-y-5">
          <Panel title="Gym profile" description="Organization status is separate from subscription billing status.">
            {canManageOrganization && (
              <div className="flex justify-end px-5 pt-4">
                <SecondaryButton type="button" onClick={() => setEditing((current) => !current)}>
                  {editing ? "Close editor" : "Edit customer"}
                </SecondaryButton>
              </div>
            )}
            {editing && (
              <form onSubmit={(event) => void saveCustomerEdit(event)} className="grid gap-4 border-b px-5 py-4 text-xs sm:grid-cols-2">
                <Field label="Gym name"><TextInput name="businessName" required defaultValue={organization.name} /></Field>
                <Field label="Business email"><TextInput name="businessEmail" type="email" required defaultValue={organization.email} /></Field>
                <Field label="Business phone"><TextInput name="businessPhone" required defaultValue={organization.phone ?? ""} /></Field>
                <Field label="Website"><TextInput name="website" type="url" defaultValue={organization.website ?? ""} /></Field>
                <Field label="Address"><TextInput name="address" defaultValue={organization.address ?? ""} /></Field>
                <Field label="City"><TextInput name="city" defaultValue={organization.city ?? ""} /></Field>
                <Field label="State"><TextInput name="state" defaultValue={organization.state ?? ""} /></Field>
                <Field label="Country"><TextInput name="country" defaultValue={organization.country ?? "India"} /></Field>
                <Field label="PIN code"><TextInput name="postalCode" defaultValue={organization.postalCode ?? ""} /></Field>
                <Field label="GSTIN"><TextInput name="gstin" defaultValue={organization.gstin ?? ""} /></Field>
                <Field label="Business type"><TextInput name="businessType" defaultValue={organization.businessType ?? ""} /></Field>
                <Field label="Business description"><TextInput name="businessDescription" defaultValue={organization.businessDescription ?? ""} /></Field>
                <div className="sm:col-span-2 flex justify-end"><PrimaryButton type="submit" disabled={saving}>{saving ? "Saving…" : "Save customer"}</PrimaryButton></div>
              </form>
            )}
            <div className="grid gap-4 p-5 text-xs sm:grid-cols-2">
              <div><p className="text-[#91a0a0]">Owner contact</p><p className="mt-1 font-semibold text-[#29494a]">{organization.email}</p><p className="mt-1 text-[#718587]">{organization.phone ?? "No phone"}</p></div>
              <div><p className="text-[#91a0a0]">Legal name</p><p className="mt-1 font-semibold text-[#29494a]">{organization.legalName ?? "Not set"}</p></div>
              <div><p className="text-[#91a0a0]">Location</p><p className="mt-1 font-semibold text-[#29494a]">{[organization.address, organization.city, organization.state].filter(Boolean).join(", ") || "Not set"}</p></div>
              <div><p className="text-[#91a0a0]">Website / onboarding</p><p className="mt-1 font-semibold text-[#29494a]">{organization.website ?? "No website"} · {organization.onboardingCompleted ? "Completed" : "Incomplete"}</p></div>
              <div className="sm:col-span-2"><p className="text-[#91a0a0]">Account status</p><div className="mt-1 flex items-center gap-2"><StatusBadge value={organization.status} />{organization.suspendedReason && <span className="text-[#718587]">{organization.suspendedReason}</span>}</div></div>
            </div>
          </Panel>

          <Panel title="Branches" description="Branch count and membership by location">
            <DataTable>
              <thead><tr><TableHead>Branch</TableHead><TableHead>Location</TableHead><TableHead>Manager</TableHead><TableHead>Members</TableHead><TableHead>Status</TableHead></tr></thead>
              <tbody>{detail.branches.map((branch) => <tr key={branch.id}><TableCell className="font-semibold">{branch.name}</TableCell><TableCell>{branch.city ?? "—"}</TableCell><TableCell>{branch.managerName ?? "Unassigned"}</TableCell><TableCell>{formatNumber(branch.memberCount)}</TableCell><TableCell><StatusBadge value={branch.status} /></TableCell></tr>)}</tbody>
            </DataTable>
          </Panel>

          <Panel title="Staff accounts">
            <DataTable>
              <thead><tr><TableHead>Name</TableHead><TableHead>Email</TableHead><TableHead>Roles</TableHead><TableHead>Status</TableHead></tr></thead>
              <tbody>{detail.staffAccounts.map((staff) => <tr key={staff.id}><TableCell className="font-medium">{staff.fullName}</TableCell><TableCell>{staff.email}</TableCell><TableCell>{staff.roles.map((role) => role.name).join(", ") || "—"}</TableCell><TableCell><StatusBadge value={staff.status} /></TableCell></tr>)}</tbody>
            </DataTable>
          </Panel>
        </div>

        <div className="space-y-5">
          <Panel title="Current subscription" description="Subscription lifecycle and gym account access are managed independently.">
            {subscription ? (
              <div className="space-y-4 p-5 text-xs">
                <div className="flex items-center justify-between"><span className="text-[#829394]">Plan</span><strong className="text-[#29494a]">{subscription.subscriptionPlan.name}</strong></div>
                <div className="flex items-center justify-between"><span className="text-[#829394]">Subscription</span><StatusBadge value={subscription.status} /></div>
                <div className="flex items-center justify-between"><span className="text-[#829394]">Billing cycle</span><strong>{subscription.cycle}</strong></div>
                <div className="flex items-center justify-between"><span className="text-[#829394]">Started</span><strong>{formatDate(subscription.startedAt)}</strong></div>
                <div className="flex items-center justify-between"><span className="text-[#829394]">Next renewal</span><strong>{formatDate(subscription.nextBillingAt)}</strong></div>
                <div className="flex items-center justify-between"><span className="text-[#829394]">Trial end</span><strong>{formatDate(subscription.trialEnd)}</strong></div>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Link href={`/subscriptions?organizationId=${organization.id}`} className="inline-flex min-h-10 items-center rounded-xl border border-[#E4EAE5] px-3 py-2 font-semibold text-[#075B55] hover:bg-[#F4F5E9]">Manage subscription</Link>
                  <button
                    type="button"
                    onClick={sendRenewalWhatsApp}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[#075B55] px-3 py-2 font-semibold text-white transition hover:bg-[#064943]"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    Send renewal message
                  </button>
                </div>
              </div>
            ) : <div className="p-5 text-xs text-[#829394]">No subscription record.</div>}
          </Panel>

          {canManageBranches && <Panel title="Branch limit override" description="-1 means unlimited. An override affects this organization only.">
            <form onSubmit={(event) => void updateLimit(event)} className="space-y-4 p-5">
              <Field label="Maximum branches"><TextInput type="number" min={-1} step={1} required value={branchLimit} onChange={(event) => setBranchLimit(event.target.value)} /></Field>
              <Field label="Reason"><TextInput required minLength={5} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Explain why this override is needed" /></Field>
              <PrimaryButton type="submit" disabled={saving || !subscription}>{saving ? "Saving…" : "Update organization limit"}</PrimaryButton>
            </form>
          </Panel>}

          <Panel title="Credit balance" description="Credit transactions are immutable and can be reviewed centrally.">
            <div className="space-y-3 p-5 text-xs">
              <div className="flex justify-between"><span>Available</span><strong>{formatNumber(credits.balance)}</strong></div>
              <div className="flex justify-between"><span>Lifetime allocated</span><strong>{formatNumber(credits.totalAllocated)}</strong></div>
              <div className="flex justify-between"><span>Lifetime consumed</span><strong>{formatNumber(credits.totalConsumed)}</strong></div>
              <Link href={`/credits?organizationId=${organization.id}`} className="inline-flex rounded-xl border px-3 py-2 font-semibold text-[#087c78] hover:bg-[#f4faf8]">Manage credits</Link>
            </div>
          </Panel>

          <Panel title="Recent platform activity">
            {detail.activity.length ? <div className="divide-y">{detail.activity.slice(0, 10).map((activity) => <div key={activity.id} className="flex justify-between gap-3 px-5 py-3 text-xs"><div><p className="font-medium text-[#456264]">{activity.action.replaceAll("_", " ")}</p><p className="mt-1 text-[10px] text-[#91a0a0]">{activity.targetType} · {activity.targetId ?? "—"}</p></div><span className="shrink-0 text-[10px] text-[#91a0a0]">{formatDate(activity.createdAt)}</span></div>)}</div> : <div className="p-5 text-xs text-[#91a0a0]">No recent organization activity.</div>}
          </Panel>
        </div>
      </div>
    </>
  );
}
