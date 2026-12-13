"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { adminRequest } from "@/lib/api";
import {
  DataTable,
  EmptyState,
  ErrorState,
  PageHeader,
  PrimaryButton,
  TableCell,
  TableHead,
  TextInput,
  formatDate,
  formatNumber,
} from "@/components/admin-ui";

interface AuditLog {
  id: string;
  action: string;
  targetType: string | null;
  targetId: string | null;
  metadata: unknown;
  ipAddress: string | null;
  createdAt: string;
  actor: { fullName: string; email: string } | null;
}

interface AuditResponse {
  items: AuditLog[];
  pagination: { page: number; totalPages: number; total: number };
}

export default function AuditLogsPage() {
  const [result, setResult] = useState<AuditResponse | null>(null);
  const [actionFilter, setActionFilter] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const query = new URLSearchParams({ page: String(page), limit: "50" });
    if (actionFilter.trim()) query.set("action", actionFilter.trim());
    if (from) query.set("from", new Date(`${from}T00:00:00`).toISOString());
    if (to) query.set("to", new Date(`${to}T23:59:59.999`).toISOString());
    try {
      setResult(await adminRequest<AuditResponse>(`/admin/audit-logs?${query}`));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not load platform audit logs.");
    } finally {
      setLoading(false);
    }
  }, [page, actionFilter, from, to]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const submitFilters = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPage(1);
  };

  return (
    <>
      <PageHeader title="Platform audit logs" description="Review administrative changes to organizations, subscriptions, credits, plans, and access controls." />
      {error && <div className="mb-4"><ErrorState message={error} onRetry={() => void load()} /></div>}
      <form onSubmit={submitFilters} className="mb-4 grid gap-2 rounded-2xl border bg-white p-4 sm:grid-cols-2 xl:grid-cols-4">
        <TextInput value={actionFilter} onChange={(event) => setActionFilter(event.target.value)} placeholder="Filter action name" />
        <TextInput type="date" aria-label="From date" value={from} onChange={(event) => setFrom(event.target.value)} />
        <TextInput type="date" aria-label="To date" value={to} onChange={(event) => setTo(event.target.value)} />
        <PrimaryButton type="submit">Apply filters</PrimaryButton>
      </form>
      <section className="overflow-hidden rounded-2xl border bg-white">
        {loading ? <div className="p-10 text-sm text-[#718587]">Loading audit history…</div> : !result?.items.length ? <EmptyState>No platform audit events match these filters.</EmptyState> : (
          <DataTable>
            <thead><tr><TableHead>Date</TableHead><TableHead>Actor</TableHead><TableHead>Action</TableHead><TableHead>Target</TableHead><TableHead>Context</TableHead></tr></thead>
            <tbody>{result.items.map((entry) => (
              <tr key={entry.id}>
                <TableCell>{formatDate(entry.createdAt)}<p className="mt-1 font-mono text-[9px] text-[#91a0a0]">{entry.id}</p></TableCell>
                <TableCell>{entry.actor?.fullName ?? "System"}<p className="mt-1 text-[10px] text-[#91a0a0]">{entry.actor?.email ?? "—"}</p></TableCell>
                <TableCell><span className="rounded-full bg-[#f0f7f5] px-2 py-1 text-[10px] font-semibold text-[#47736e]">{entry.action.replaceAll("_", " ")}</span></TableCell>
                <TableCell>{entry.targetType ?? "—"}<p className="mt-1 max-w-[190px] truncate font-mono text-[9px] text-[#91a0a0]">{entry.targetId ?? "—"}</p></TableCell>
                <TableCell><details className="max-w-[360px]"><summary className="cursor-pointer text-[10px] font-semibold text-[#087c78]">View metadata</summary><pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-[#f7faf9] p-2 text-[9px] text-[#607779]">{JSON.stringify(entry.metadata ?? {}, null, 2)}</pre><p className="mt-1 text-[9px] text-[#91a0a0]">IP: {entry.ipAddress ?? "Unavailable"}</p></details></TableCell>
              </tr>
            ))}</tbody>
          </DataTable>
        )}
        {result && result.pagination.totalPages > 1 && <div className="flex items-center justify-between border-t px-5 py-3"><span className="text-xs text-[#829394]">{formatNumber(result.pagination.total)} audit events · Page {page}/{result.pagination.totalPages}</span><div className="flex gap-2"><PrimaryButton disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</PrimaryButton><PrimaryButton disabled={page >= result.pagination.totalPages} onClick={() => setPage((value) => value + 1)}>Next</PrimaryButton></div></div>}
      </section>
    </>
  );
}
