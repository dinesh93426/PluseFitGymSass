"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Search } from "lucide-react";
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
  formatNumber,
} from "@/components/admin-ui";

interface BranchRow {
  id: string;
  organizationId: string;
  organizationName: string;
  name: string;
  city: string | null;
  address: string | null;
  manager: string | null;
  status: string;
  memberCount: number;
  branchCount: number;
  branchLimit: number | null;
}

interface BranchResponse {
  items: BranchRow[];
  pagination: { page: number; totalPages: number; total: number };
}

export default function BranchesPage() {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<BranchResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const query = new URLSearchParams({ page: String(page), limit: "25" });
    if (search.trim()) query.set("search", search.trim());
    try {
      setResult(await adminRequest<BranchResponse>(`/admin/branches?${query}`));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not load branches.");
    } finally {
      setLoading(false);
    }
  }, [page, search]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  return (
    <>
      <PageHeader title="Branch management" description="View branch ownership, managers, member counts, and each gym’s current limit." />
      <div className="mb-4 max-w-xl">
        <div className="relative">
          <Search size={16} className="absolute left-3 top-3 text-[#93a1a1]" />
          <TextInput className="pl-9" placeholder="Search gym or branch" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
        </div>
      </div>
      {error && <ErrorState message={error} onRetry={() => void load()} />}
      <section className="overflow-hidden rounded-2xl border bg-white">
        {loading ? <div className="p-10 text-sm text-[#718587]">Loading branches…</div> : !result?.items.length ? (
          <EmptyState>No branches match the current search.</EmptyState>
        ) : (
          <DataTable>
            <thead><tr><TableHead>Branch</TableHead><TableHead>Gym organization</TableHead><TableHead>Location</TableHead><TableHead>Manager</TableHead><TableHead>Members</TableHead><TableHead>Gym usage / limit</TableHead><TableHead>Status</TableHead></tr></thead>
            <tbody>
              {result.items.map((branch) => (
                <tr key={branch.id}>
                  <TableCell><p className="font-semibold">{branch.name}</p><p className="mt-1 text-[10px] text-[#91a0a0]">{branch.address ?? "No street address"}</p></TableCell>
                  <TableCell><Link href={`/organizations/${branch.organizationId}`} className="font-medium text-[#087c78] hover:underline">{branch.organizationName}</Link></TableCell>
                  <TableCell>{branch.city ?? "—"}</TableCell>
                  <TableCell>{branch.manager ?? "Unassigned"}</TableCell>
                  <TableCell>{formatNumber(branch.memberCount)}</TableCell>
                  <TableCell>{formatNumber(branch.branchCount)} / {branch.branchLimit === null || branch.branchLimit < 0 ? "Unlimited" : branch.branchLimit}</TableCell>
                  <TableCell><span className="rounded-full bg-[#edf4ff] px-2.5 py-1 text-[10px] font-semibold text-[#5279b9]">{branch.status}</span></TableCell>
                </tr>
              ))}
            </tbody>
          </DataTable>
        )}
        {result && result.pagination.totalPages > 1 && <div className="flex items-center justify-between border-t px-5 py-3"><span className="text-xs text-[#829394]">{formatNumber(result.pagination.total)} branches · Page {page} of {result.pagination.totalPages}</span><div className="flex gap-2"><PrimaryButton disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</PrimaryButton><PrimaryButton disabled={page >= result.pagination.totalPages} onClick={() => setPage((value) => value + 1)}>Next</PrimaryButton></div></div>}
      </section>
    </>
  );
}
