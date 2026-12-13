"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { adminRequest } from "@/lib/api";
import { useAdminResource } from "@/hooks/use-admin-resource";
import { useAdminAuth } from "@/auth/admin-auth-provider";
import {
  DataTable,
  EmptyState,
  ErrorState,
  Field,
  PageHeader,
  Panel,
  PrimaryButton,
  SelectInput,
  StatusBadge,
  TableCell,
  TableHead,
  TextInput,
  formatDate,
  formatNumber,
} from "@/components/admin-ui";

interface SubscriptionPlanOption {
  id: string;
  name: string;
  code: string;
  isActive: boolean;
}

interface SubscriptionRow {
  id: string;
  organizationId: string;
  organization: { id: string; name: string; status: string; email: string };
  subscriptionPlan: { id: string; name: string; code: string; monthlyPriceInr: number; annualPriceInr: number };
  cycle: string;
  status: string;
  startedAt: string | null;
  nextBillingAt: string | null;
  currentPeriodEnd: string;
  expiresAt: string | null;
}

interface SubscriptionsResponse {
  items: SubscriptionRow[];
  pagination: { page: number; totalPages: number; total: number };
}

export default function SubscriptionsPage() {
  const { user } = useAdminAuth();
  const canManageSubscriptions = ["SUPER_ADMIN", "BILLING_ADMIN"].includes(user?.role ?? "");
  const [result, setResult] = useState<SubscriptionsResponse | null>(null);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [organizationId, setOrganizationId] = useState("");
  const [action, setAction] = useState("CHANGE_PLAN");
  const [planId, setPlanId] = useState("");
  const [cycle, setCycle] = useState("MONTHLY");
  const [days, setDays] = useState("");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const { data: plans } = useAdminResource<SubscriptionPlanOption[]>("/admin/plans");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const query = new URLSearchParams({ page: String(page), limit: "25" });
    if (search.trim()) query.set("search", search.trim());
    if (statusFilter) query.set("status", statusFilter);
    try {
      setResult(await adminRequest<SubscriptionsResponse>(`/admin/subscriptions?${query}`));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not load subscriptions.");
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams(window.location.search);
      setOrganizationId(params.get("organizationId") ?? "");
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const submitAction = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!window.confirm(`Confirm ${action.replaceAll("_", " ").toLowerCase()} for organization ${organizationId}? This does not mark any unpaid invoice as paid.`)) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await adminRequest(`/admin/subscriptions/${organizationId}/actions`, {
        method: "POST",
        body: {
          action,
          reason: reason.trim(),
          ...(action === "CHANGE_PLAN" ? { planId, cycle } : {}),
          ...(["EXTEND", "GRANT_TRIAL"].includes(action) ? { days: Number(days) } : {}),
        },
      });
      setNotice("Subscription administration action completed and audited.");
      setReason("");
      setDays("");
      await load();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not update subscription.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader title="Subscriptions" description="Review billing status and apply audited administrative changes without changing payment records." />
      {error && <div className="mb-4"><ErrorState message={error} onRetry={() => void load()} /></div>}
      {notice && <p className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">{notice}</p>}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.3fr)_minmax(320px,0.7fr)]">
        <Panel title="Organization subscriptions">
          <div className="flex flex-col gap-2 p-4 sm:flex-row">
            <TextInput className="flex-1" placeholder="Search organization name" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
            <SelectInput value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setPage(1); }}>
              <option value="">All statuses</option>{["TRIALING", "ACTIVE", "GRACE", "PAST_DUE", "SUSPENDED", "CANCELLED", "EXPIRED"].map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}
            </SelectInput>
          </div>
          {loading ? <div className="p-8 text-sm text-[#718587]">Loading subscriptions…</div> : !result?.items.length ? <EmptyState>No subscriptions found.</EmptyState> : (
            <DataTable>
              <thead><tr><TableHead>Gym / owner</TableHead><TableHead>Plan</TableHead><TableHead>Cycle</TableHead><TableHead>Subscription</TableHead><TableHead>Next billing</TableHead><TableHead>Account</TableHead></tr></thead>
              <tbody>{result.items.map((subscription) => <tr key={subscription.id}>
                <TableCell><Link href={`/organizations/${subscription.organizationId}`} className="font-semibold text-[#087c78] hover:underline">{subscription.organization.name}</Link><p className="mt-1 text-[10px] text-[#91a0a0]">{subscription.organization.email}</p><button type="button" onClick={() => setOrganizationId(subscription.organizationId)} className="mt-1 text-[10px] font-semibold text-[#718587] hover:text-[#087c78]">Select for action</button></TableCell>
                <TableCell><p className="font-medium">{subscription.subscriptionPlan.name}</p><p className="mt-1 text-[10px] text-[#91a0a0]">{subscription.cycle === "ANNUAL" ? formatNumber(subscription.subscriptionPlan.annualPriceInr) : formatNumber(subscription.subscriptionPlan.monthlyPriceInr)} INR / {subscription.cycle.toLowerCase()}</p></TableCell>
                <TableCell>{subscription.cycle}</TableCell><TableCell><StatusBadge value={subscription.status} /></TableCell><TableCell>{formatDate(subscription.nextBillingAt)}</TableCell><TableCell><StatusBadge value={subscription.organization.status} /></TableCell>
              </tr>)}</tbody>
            </DataTable>
          )}
          {result && result.pagination.totalPages > 1 && <div className="flex items-center justify-between border-t px-5 py-3"><span className="text-xs text-[#829394]">{formatNumber(result.pagination.total)} subscriptions · Page {page}/{result.pagination.totalPages}</span><div className="flex gap-2"><PrimaryButton disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</PrimaryButton><PrimaryButton disabled={page >= result.pagination.totalPages} onClick={() => setPage((value) => value + 1)}>Next</PrimaryButton></div></div>}
        </Panel>

        {canManageSubscriptions && <Panel title="Administrative subscription action" description="Only subscription metadata is changed; payments are never marked paid from this panel.">
          <form onSubmit={(event) => void submitAction(event)} className="space-y-4 p-5">
            <Field label="Organization ID"><TextInput required value={organizationId} onChange={(event) => setOrganizationId(event.target.value)} placeholder="Select a row or paste organization UUID" /></Field>
            <Field label="Action"><SelectInput className="w-full" value={action} onChange={(event) => setAction(event.target.value)}>
              <option value="CHANGE_PLAN">Change plan / billing cycle</option><option value="EXTEND">Extend subscription period</option><option value="GRANT_TRIAL">Grant trial access</option><option value="SUSPEND">Suspend subscription</option><option value="REACTIVATE">Reactivate subscription</option>
            </SelectInput></Field>
            {action === "CHANGE_PLAN" && <>
              <Field label="Active plan"><SelectInput className="w-full" required value={planId} onChange={(event) => setPlanId(event.target.value)}><option value="">Select a plan</option>{(plans ?? []).filter((plan) => plan.isActive).map((plan) => <option key={plan.id} value={plan.id}>{plan.name} ({plan.code})</option>)}</SelectInput></Field>
              <Field label="Billing cycle"><SelectInput className="w-full" value={cycle} onChange={(event) => setCycle(event.target.value)}><option value="MONTHLY">Monthly</option><option value="ANNUAL">Annual</option></SelectInput></Field>
            </>}
            {["EXTEND", "GRANT_TRIAL"].includes(action) && <Field label={action === "EXTEND" ? "Extension days" : "Trial days"}><TextInput type="number" min={1} max={action === "EXTEND" ? 3650 : 365} step={1} required value={days} onChange={(event) => setDays(event.target.value)} /></Field>}
            <Field label="Reason"><TextInput minLength={5} maxLength={500} required value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Required for the audit log" /></Field>
            <PrimaryButton type="submit" disabled={saving}>{saving ? "Applying…" : "Confirm administrative action"}</PrimaryButton>
          </form>
        </Panel>}
      </div>
    </>
  );
}
