"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { adminRequest, downloadAdminCsv } from "@/lib/api";
import {
  DataTable,
  EmptyState,
  ErrorState,
  PageHeader,
  PrimaryButton,
  SelectInput,
  TableCell,
  TableHead,
  TextInput,
  formatDate,
  formatNumber,
} from "@/components/admin-ui";

interface CreditTransactionRow {
  id: string;
  organizationId: string;
  type: string;
  amount: number;
  previousBalance: number;
  newBalance: number;
  reason: string;
  createdAt: string;
  organization: { id: string; name: string };
  actor: { fullName: string; email: string } | null;
}

interface TransactionResponse {
  items: CreditTransactionRow[];
  pagination: { page: number; totalPages: number; total: number };
}

const transactionTypes = ["ADMIN_ADD", "ADMIN_DEDUCT", "PROMOTIONAL", "RESERVED", "CONSUME", "RELEASED", "EXPIRED", "REVERSAL"];

function buildTransactionQuery(filters: {
  page: number;
  organizationId: string;
  type: string;
  from: string;
  to: string;
}, includePaging: boolean) {
  const query = new URLSearchParams();
  if (includePaging) {
    query.set("page", String(filters.page));
    query.set("limit", "50");
  }
  if (filters.organizationId.trim()) query.set("organizationId", filters.organizationId.trim());
  if (filters.type) query.set("type", filters.type);
  if (filters.from) query.set("from", new Date(`${filters.from}T00:00:00`).toISOString());
  if (filters.to) query.set("to", new Date(`${filters.to}T23:59:59.999`).toISOString());
  return query.toString();
}

export default function CreditTransactionsPage() {
  const [result, setResult] = useState<TransactionResponse | null>(null);
  const [organizationId, setOrganizationId] = useState("");
  const [type, setType] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const query = buildTransactionQuery({ page, organizationId, type, from, to }, true);
      setResult(await adminRequest<TransactionResponse>(`/admin/credit-transactions?${query}`));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not load credit transactions.");
    } finally {
      setLoading(false);
    }
  }, [page, organizationId, type, from, to]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const applyFilters = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPage(1);
    void load();
  };

  const exportCsv = async () => {
    setExporting(true);
    setError("");
    try {
      const query = buildTransactionQuery({ page, organizationId, type, from, to }, false);
      const blob = await downloadAdminCsv(`/admin/credit-transactions/export.csv?${query}`);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "fitboat-credit-transactions.csv";
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not export credit transactions.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <>
      <PageHeader title="Credit transaction ledger" description="Immutable, cross-organization history of credit changes, usage, reservations, and expirations." action={<PrimaryButton disabled={exporting} onClick={() => void exportCsv()}>{exporting ? "Preparing CSV…" : "Export CSV"}</PrimaryButton>} />
      {error && <div className="mb-4"><ErrorState message={error} onRetry={() => void load()} /></div>}
      <form onSubmit={applyFilters} className="mb-4 grid gap-2 rounded-2xl border bg-white p-4 sm:grid-cols-2 xl:grid-cols-5">
        <TextInput value={organizationId} onChange={(event) => setOrganizationId(event.target.value)} placeholder="Organization ID (optional)" />
        <SelectInput value={type} onChange={(event) => setType(event.target.value)}><option value="">All transaction types</option>{transactionTypes.map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}</SelectInput>
        <TextInput type="date" aria-label="From date" value={from} onChange={(event) => setFrom(event.target.value)} />
        <TextInput type="date" aria-label="To date" value={to} onChange={(event) => setTo(event.target.value)} />
        <PrimaryButton type="submit">Apply filters</PrimaryButton>
      </form>
      <section className="overflow-hidden rounded-2xl border bg-white">
        {loading ? <div className="p-10 text-sm text-[#718587]">Loading transaction ledger…</div> : !result?.items.length ? <EmptyState>No credit transactions match these filters.</EmptyState> : (
          <DataTable>
            <thead><tr><TableHead>Transaction / date</TableHead><TableHead>Organization</TableHead><TableHead>Type</TableHead><TableHead>Amount</TableHead><TableHead>Previous</TableHead><TableHead>New balance</TableHead><TableHead>Reason / admin</TableHead></tr></thead>
            <tbody>{result.items.map((transaction) => (
              <tr key={transaction.id}>
                <TableCell><p className="font-mono text-[10px]">{transaction.id}</p><p className="mt-1 text-[10px] text-[#91a0a0]">{formatDate(transaction.createdAt)}</p></TableCell>
                <TableCell><p className="font-semibold">{transaction.organization.name}</p><p className="mt-1 font-mono text-[9px] text-[#91a0a0]">{transaction.organizationId}</p></TableCell>
                <TableCell><span className="rounded-full bg-[#f0f7f5] px-2 py-1 text-[10px] font-semibold text-[#47736e]">{transaction.type.replaceAll("_", " ")}</span></TableCell>
                <TableCell className="font-semibold tabular-nums">{formatNumber(transaction.amount)}</TableCell>
                <TableCell className="tabular-nums">{formatNumber(transaction.previousBalance)}</TableCell>
                <TableCell className="font-semibold tabular-nums">{formatNumber(transaction.newBalance)}</TableCell>
                <TableCell><p className="max-w-[260px] whitespace-normal">{transaction.reason}</p><p className="mt-1 text-[10px] text-[#91a0a0]">{transaction.actor?.fullName ?? "System"}{transaction.actor?.email ? ` · ${transaction.actor.email}` : ""}</p></TableCell>
              </tr>
            ))}</tbody>
          </DataTable>
        )}
        {result && result.pagination.totalPages > 1 && <div className="flex items-center justify-between border-t px-5 py-3"><span className="text-xs text-[#829394]">{formatNumber(result.pagination.total)} transactions · Page {page}/{result.pagination.totalPages}</span><div className="flex gap-2"><PrimaryButton disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</PrimaryButton><PrimaryButton disabled={page >= result.pagination.totalPages} onClick={() => setPage((value) => value + 1)}>Next</PrimaryButton></div></div>}
      </section>
    </>
  );
}
