"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { useAdminResource } from "@/hooks/use-admin-resource";
import { adminRequest } from "@/lib/api";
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

interface CreditAccount {
  organizationId: string;
  organizationName: string;
  balance: number;
  totalAllocated: number;
  totalConsumed: number;
  lastTransactionAt: string | null;
  creditStatus: string;
}

interface CreditAccountsResponse {
  items: CreditAccount[];
  pagination: { page: number; totalPages: number; total: number };
}

interface OrganizationOption {
  id: string;
  name: string;
}

interface CreditRules {
  featureCode: string;
  unitLabel: string;
  enabled: boolean;
  creditUnitsPerUse: number;
}

export default function CreditsPage() {
  const { user } = useAdminAuth();
  const canManageCredits = ["SUPER_ADMIN", "BILLING_ADMIN"].includes(user?.role ?? "");
  const [accounts, setAccounts] = useState<CreditAccountsResponse | null>(null);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [organizationId, setOrganizationId] = useState("");
  const [action, setAction] = useState("ADD");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [expiry, setExpiry] = useState("");
  const [organizationSearch, setOrganizationSearch] = useState("");
  const [organizations, setOrganizations] = useState<OrganizationOption[]>([]);
  const [organizationSearchError, setOrganizationSearchError] = useState("");
  const [ruleEdits, setRuleEdits] = useState<Record<string, Partial<CreditRules>>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const idempotencyKey = useRef<string | null>(null);

  const loadAccounts = useCallback(async () => {
    setLoading(true);
    setError("");
    const query = new URLSearchParams({ page: String(page), limit: "25" });
    if (search.trim()) query.set("search", search.trim());
    try {
      setAccounts(await adminRequest<CreditAccountsResponse>(`/admin/credits?${query}`));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not load credit accounts.");
    } finally {
      setLoading(false);
    }
  }, [page, search]);

  useEffect(() => {
    const timer = window.setTimeout(() => void loadAccounts(), 0);
    return () => window.clearTimeout(timer);
  }, [loadAccounts]);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams(window.location.search);
      setOrganizationId(params.get("organizationId") ?? "");
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(async () => {
      const query = new URLSearchParams({ page: "1", limit: "100" });
      if (organizationSearch.trim()) query.set("search", organizationSearch.trim());
      try {
        const response = await adminRequest<{ items: Array<{ id: string; name: string }> }>(`/admin/organizations?${query}`);
        setOrganizations(response.items.map((item) => ({ id: item.id, name: item.name })));
        setOrganizationSearchError("");
      } catch (requestError) {
        setOrganizations([]);
        setOrganizationSearchError(requestError instanceof Error ? requestError.message : "Could not search organizations.");
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [organizationSearch]);

  const usageRules = useAdminResource<CreditRules[]>("/admin/credits/usage-rules");
  const rules = (usageRules.data ?? []).map((rule) => ({ ...rule, ...ruleEdits[rule.featureCode] }));
  const editRule = (featureCode: string, patch: Partial<CreditRules>) => {
    setRuleEdits((current) => ({ ...current, [featureCode]: { ...current[featureCode], ...patch } }));
  };

  const submitAdjustment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setNotice("");
    setSaving(true);
    try {
      await adminRequest("/admin/credits/adjust", {
        method: "POST",
        body: {
          organizationId,
          action,
          amount: Number(amount),
          reason: reason.trim(),
          idempotencyKey: idempotencyKey.current ?? (idempotencyKey.current = `admin-credit:${crypto.randomUUID()}`),
          ...(expiry ? { expiresAt: new Date(expiry).toISOString() } : {}),
        },
      });
      setAmount("");
      setReason("");
      setExpiry("");
      idempotencyKey.current = null;
      setNotice("Credit ledger transaction recorded.");
      await loadAccounts();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not record credit transaction.");
    } finally {
      setSaving(false);
    }
  };

  const saveRule = async (rule: CreditRules) => {
    setError("");
    setNotice("");
    try {
      await adminRequest(`/admin/credits/usage-rules/${rule.featureCode}`, {
        method: "PATCH",
        body: { enabled: rule.enabled, unitLabel: rule.unitLabel, creditUnitsPerUse: Number(rule.creditUnitsPerUse) },
      });
      setNotice(`${rule.featureCode.replaceAll("_", " ")} usage rule saved.`);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not update usage rule.");
    }
  };

  return (
    <>
      <PageHeader title="Credit management" description="Allocate, deduct, and grant promotional credits with a complete transaction ledger." />
      {error && <div className="mb-4"><ErrorState message={error} onRetry={() => void loadAccounts()} /></div>}
      {notice && <p className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">{notice}</p>}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.3fr)_minmax(320px,0.7fr)]">
        <Panel title="Organization credit balances" description="Balances and totals are integer credit units.">
          <div className="p-4">
            <TextInput className="flex-1" placeholder="Search gym organization" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
          </div>
          {loading ? <div className="p-8 text-sm text-[#718587]">Loading credit accounts…</div> : !accounts?.items.length ? <EmptyState>No credit accounts found.</EmptyState> : (
            <DataTable>
              <thead><tr><TableHead>Gym organization</TableHead><TableHead>Available</TableHead><TableHead>Allocated</TableHead><TableHead>Consumed</TableHead><TableHead>Last transaction</TableHead><TableHead>Status</TableHead></tr></thead>
              <tbody>{accounts.items.map((account) => <tr key={account.organizationId}>
                <TableCell><Link href={`/organizations/${account.organizationId}`} className="font-semibold text-[#087c78] hover:underline">{account.organizationName}</Link><button type="button" className="ml-2 text-[10px] font-semibold text-[#829394] hover:text-[#087c78]" onClick={() => setOrganizationId(account.organizationId)}>Select</button></TableCell>
                <TableCell className="font-semibold">{formatNumber(account.balance)}</TableCell><TableCell>{formatNumber(account.totalAllocated)}</TableCell><TableCell>{formatNumber(account.totalConsumed)}</TableCell><TableCell>{formatDate(account.lastTransactionAt)}</TableCell><TableCell><StatusBadge value={account.creditStatus} /></TableCell>
              </tr>)}</tbody>
            </DataTable>
          )}
          {accounts && accounts.pagination.totalPages > 1 && <div className="flex items-center justify-between border-t px-5 py-3"><span className="text-xs text-[#829394]">{formatNumber(accounts.pagination.total)} organizations · Page {page}/{accounts.pagination.totalPages}</span><div className="flex gap-2"><PrimaryButton disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</PrimaryButton><PrimaryButton disabled={page >= accounts.pagination.totalPages} onClick={() => setPage((value) => value + 1)}>Next</PrimaryButton></div></div>}
        </Panel>

        {canManageCredits && <div className="space-y-5">
          <Panel title="Record credit change" description="A unique request key makes each adjustment idempotent.">
            <form onSubmit={(event) => void submitAdjustment(event)} className="space-y-4 p-5">
              <Field label="Find organization">
                <TextInput value={organizationSearch} onChange={(event) => setOrganizationSearch(event.target.value)} placeholder="Search by gym name" />
                <SelectInput className="mt-2 w-full" required value={organizationId} onChange={(event) => { setOrganizationId(event.target.value); idempotencyKey.current = null; }}>
                  <option value="">Select a gym organization</option>
                  {organizations.map((organization) => <option key={organization.id} value={organization.id}>{organization.name} · {organization.id}</option>)}
                </SelectInput>
              </Field>
              {organizationSearchError && <p className="text-[11px] text-rose-700">{organizationSearchError}</p>}
              <Field label="Transaction type"><SelectInput className="w-full" value={action} onChange={(event) => { setAction(event.target.value); idempotencyKey.current = null; }}><option value="ADD">Add credits</option><option value="DEDUCT">Deduct credits</option><option value="PROMOTIONAL">Promotional credits</option></SelectInput></Field>
              <Field label="Integer amount"><TextInput type="number" min={1} max={2000000000} step={1} required value={amount} onChange={(event) => { setAmount(event.target.value); idempotencyKey.current = null; }} /></Field>
              <Field label="Reason"><TextInput minLength={5} maxLength={500} required value={reason} onChange={(event) => { setReason(event.target.value); idempotencyKey.current = null; }} placeholder="Provide an auditable reason" /></Field>
              {action !== "DEDUCT" && <Field label="Optional credit expiry"><TextInput type="date" value={expiry} onChange={(event) => { setExpiry(event.target.value); idempotencyKey.current = null; }} /></Field>}
              <PrimaryButton type="submit" disabled={saving}>{saving ? "Recording…" : "Record credit transaction"}</PrimaryButton>
            </form>
          </Panel>
          <Panel title="Configurable credit usage" description="Rules are disabled by default; enable only after setting your credit policy.">
            {usageRules.error && <div className="p-4"><ErrorState message={usageRules.error} onRetry={() => void usageRules.reload()} /></div>}
            <div className="divide-y">
              {rules.map((rule) => <div key={rule.featureCode} className="space-y-3 p-4">
                <div className="flex items-center justify-between"><p className="text-xs font-semibold text-[#355355]">{rule.featureCode.replaceAll("_", " ")}</p><label className="flex items-center gap-2 text-[11px] text-[#718587]"><input type="checkbox" checked={rule.enabled} onChange={(event) => editRule(rule.featureCode, { enabled: event.target.checked })} /> Enabled</label></div>
                <div className="grid grid-cols-2 gap-2"><TextInput value={rule.unitLabel} onChange={(event) => editRule(rule.featureCode, { unitLabel: event.target.value })} placeholder="Usage unit label" /><TextInput type="number" min={0} step={1} value={rule.creditUnitsPerUse} onChange={(event) => editRule(rule.featureCode, { creditUnitsPerUse: Number(event.target.value) })} /></div>
                <button type="button" onClick={() => void saveRule(rule)} className="text-[11px] font-semibold text-[#087c78] hover:underline">Save rule</button>
              </div>)}
            </div>
          </Panel>
        </div>}
      </div>
      <div className="mt-5 text-right"><Link href="/credit-transactions" className="text-xs font-semibold text-[#087c78] hover:underline">View all credit transactions →</Link></div>
    </>
  );
}
