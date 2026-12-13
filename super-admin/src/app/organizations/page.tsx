"use client";

import Link from "next/link";
import { Plus, Search } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useAdminAuth } from "@/auth/admin-auth-provider";
import { adminRequest } from "@/lib/api";
import {
  DataTable,
  EmptyState,
  ErrorState,
  PageHeader,
  PrimaryButton,
  SelectInput,
  StatusBadge,
  TableCell,
  TableHead,
  TextInput,
  formatDate,
  formatNumber,
} from "@/components/admin-ui";

interface OrganizationRow {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  status: string;
  createdAt: string;
  owner: { fullName: string; email: string; phone: string | null } | null;
  branchCount: number;
  memberCount: number;
  subscription: { planName: string; status: string; cycle: string; renewalAt: string | null } | null;
  credits: { balance: number };
}

interface OrganizationListResponse {
  items: OrganizationRow[];
  pagination: { page: number; totalPages: number; total: number };
}

export default function OrganizationsPage() {
  const { user } = useAdminAuth();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<OrganizationListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const query = new URLSearchParams({ page: String(page), limit: "25" });
    if (search.trim()) query.set("search", search.trim());
    if (status) query.set("status", status);
    try {
      setResult(await adminRequest<OrganizationListResponse>(`/admin/organizations?${query}`));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not load organizations.");
    } finally {
      setLoading(false);
    }
  }, [page, search, status]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const filter = (value: string, setValue: (value: string) => void) => {
    setValue(value);
    setPage(1);
  };

  return (
    <>
      <PageHeader
        title="Gym organizations"
        description="Review registered gyms, owners, usage, plan, and account status."
        action={user?.role === "SUPER_ADMIN" ? (
          <Link
            href="/organizations/new"
            className="inline-flex items-center gap-2 rounded-xl bg-[#087c78] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#066864]"
          >
            <Plus size={15} /> Add New Gym Customer
          </Link>
        ) : undefined}
      />
      <div className="mb-4 flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search size={16} className="absolute left-3 top-3 text-[#93a1a1]" />
          <TextInput className="pl-9" placeholder="Search gym, email, phone, or slug" value={search} onChange={(event) => filter(event.target.value, setSearch)} />
        </div>
        <SelectInput value={status} onChange={(event) => filter(event.target.value, setStatus)}>
          <option value="">All account statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="SUSPENDED">Suspended</option>
        </SelectInput>
      </div>
      {error && <ErrorState message={error} onRetry={() => void load()} />}
      <section className="overflow-hidden rounded-2xl border bg-white shadow-[0_8px_24px_rgba(20,65,65,0.035)]">
        {loading ? (
          <div className="p-10 text-sm text-[#718587]">Loading gym organizations…</div>
        ) : !result?.items.length ? (
          <EmptyState>No gym organizations match the current filters.</EmptyState>
        ) : (
          <DataTable>
            <thead>
              <tr>
                <TableHead>Gym / owner</TableHead>
                <TableHead>Contact</TableHead>
                <TableHead>Plan / subscription</TableHead>
                <TableHead>Branches</TableHead>
                <TableHead>Members</TableHead>
                <TableHead>Credits</TableHead>
                <TableHead>Account</TableHead>
              </tr>
            </thead>
            <tbody>
              {result.items.map((organization) => (
                <tr key={organization.id} className="hover:bg-[#fbfdfc]">
                  <TableCell>
                    <Link href={`/organizations/${organization.id}`} className="font-semibold text-[#087c78] hover:underline">{organization.name}</Link>
                    <p className="mt-1 text-[10px] text-[#91a0a0]">{organization.owner?.fullName ?? "Owner not assigned"} · joined {formatDate(organization.createdAt)}</p>
                  </TableCell>
                  <TableCell>
                    <p>{organization.owner?.email ?? organization.email}</p>
                    <p className="mt-1 text-[10px] text-[#91a0a0]">{organization.owner?.phone ?? organization.phone ?? "No phone"}</p>
                  </TableCell>
                  <TableCell>
                    <p className="font-medium">{organization.subscription?.planName ?? "No plan"}</p>
                    {organization.subscription && <div className="mt-1 flex items-center gap-2"><StatusBadge value={organization.subscription.status} /><span className="text-[10px] text-[#91a0a0]">{organization.subscription.cycle}</span></div>}
                  </TableCell>
                  <TableCell>{formatNumber(organization.branchCount)}</TableCell>
                  <TableCell>{formatNumber(organization.memberCount)}</TableCell>
                  <TableCell>{formatNumber(organization.credits.balance)}</TableCell>
                  <TableCell><StatusBadge value={organization.status} /></TableCell>
                </tr>
              ))}
            </tbody>
          </DataTable>
        )}
        {result && result.pagination.totalPages > 1 && (
          <div className="flex items-center justify-between border-t px-5 py-3">
            <span className="text-xs text-[#829394]">{formatNumber(result.pagination.total)} organizations · Page {page} of {result.pagination.totalPages}</span>
            <div className="flex gap-2">
              <PrimaryButton disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</PrimaryButton>
              <PrimaryButton disabled={page >= result.pagination.totalPages} onClick={() => setPage((value) => value + 1)}>Next</PrimaryButton>
            </div>
          </div>
        )}
      </section>
    </>
  );
}
