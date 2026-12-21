"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Building2, CheckCircle2, Clock, LifeBuoy, Mail, MapPin, Phone, User } from "lucide-react";
import { adminRequest } from "@/lib/api";
import { useAdminAuth } from "@/auth/admin-auth-provider";
import {
  EmptyState,
  ErrorState,
  MetricCard,
  PageHeader,
  Panel,
  PrimaryButton,
  SelectInput,
  StatusBadge,
  TextInput,
  formatDate,
  formatNumber,
} from "@/components/admin-ui";

interface ComplaintItem {
  id: string;
  ticketNumber: string;
  category: string;
  priority: string;
  status: string;
  subject: string;
  description: string;
  pageUrl: string | null;
  resolutionNotes: string | null;
  createdAt: string;
  updatedAt: string;
  organization: {
    id: string;
    name: string;
    email: string;
    phone: string;
    city: string | null;
    state: string | null;
    status: string;
  };
  submittedBy: {
    id: string;
    fullName: string;
    email: string;
    phone: string | null;
  } | null;
}

interface ComplaintsResponse {
  summary: {
    total: number;
    open: number;
    inProgress: number;
    resolved: number;
    closed: number;
  };
  items: ComplaintItem[];
}

export default function ComplaintsPage() {
  const { user } = useAdminAuth();
  const canManage = ["SUPER_ADMIN", "OPERATIONS_ADMIN", "SUPPORT_ADMIN"].includes(user?.role ?? "");

  const [data, setData] = useState<ComplaintsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [draftStatus, setDraftStatus] = useState<Record<string, string>>({});
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const query = new URLSearchParams();
    if (search.trim()) query.set("search", search.trim());
    if (statusFilter) query.set("status", statusFilter);
    if (categoryFilter) query.set("category", categoryFilter);
    try {
      const res = await adminRequest<ComplaintsResponse>(
        `/admin/complaints${query.toString() ? `?${query}` : ""}`
      );
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load gym complaints.");
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, categoryFilter]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const saveUpdate = async (item: ComplaintItem) => {
    const nextStatus = draftStatus[item.id] ?? item.status;
    const nextNotes = draftNotes[item.id] ?? item.resolutionNotes ?? "";
    setSavingId(item.id);
    setError("");
    setNotice("");
    try {
      await adminRequest(`/admin/complaints/${item.id}`, {
        method: "PATCH",
        body: { status: nextStatus, resolutionNotes: nextNotes },
      });
      setNotice(`Updated ticket ${item.ticketNumber} (${item.organization.name}).`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update complaint.");
    } finally {
      setSavingId(null);
    }
  };

  return (
    <>
      <PageHeader
        title="Gym complaints & support tickets"
        description="View support tickets, bug reports, and complaints submitted by gym owners with full gym contact details."
      />
      {error && (
        <div className="mb-4">
          <ErrorState message={error} onRetry={() => void load()} />
        </div>
      )}
      {notice && (
        <p className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">
          {notice}
        </p>
      )}

      <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Total tickets"
          value={formatNumber(data?.summary.total ?? 0)}
          icon={<LifeBuoy size={18} />}
        />
        <MetricCard
          label="Open complaints"
          value={formatNumber(data?.summary.open ?? 0)}
          icon={<Clock size={18} />}
          tone="amber"
        />
        <MetricCard
          label="In progress"
          value={formatNumber(data?.summary.inProgress ?? 0)}
          icon={<Building2 size={18} />}
          tone="blue"
        />
        <MetricCard
          label="Resolved / Closed"
          value={formatNumber((data?.summary.resolved ?? 0) + (data?.summary.closed ?? 0))}
          icon={<CheckCircle2 size={18} />}
          tone="mint"
        />
      </div>

      <Panel
        title="Submitted complaints"
        description="All tickets submitted from the Gym Owner Support & Help page."
      >
        <div className="flex flex-col gap-2 border-b border-[#E4EAE5] p-4 sm:flex-row">
          <TextInput
            className="flex-1"
            placeholder="Search ticket #, gym name, subject, or complaint…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <SelectInput
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
          >
            <option value="">All statuses</option>
            <option value="OPEN">Open</option>
            <option value="IN_PROGRESS">In progress</option>
            <option value="RESOLVED">Resolved</option>
            <option value="CLOSED">Closed</option>
          </SelectInput>
          <SelectInput
            value={categoryFilter}
            onChange={(event) => setCategoryFilter(event.target.value)}
          >
            <option value="">All categories</option>
            <option value="SUPPORT">General Support</option>
            <option value="BUG">Bug Report</option>
            <option value="BILLING">Billing</option>
            <option value="FEEDBACK">Feedback</option>
          </SelectInput>
        </div>

        {loading ? (
          <div className="p-8 text-sm text-[#84918D]">Loading complaints…</div>
        ) : !data?.items.length ? (
          <EmptyState>No gym complaints or support tickets submitted yet.</EmptyState>
        ) : (
          <div className="divide-y divide-[#E4EAE5]">
            {data.items.map((item) => {
              const currentStatus = draftStatus[item.id] ?? item.status;
              const currentNotes = draftNotes[item.id] ?? item.resolutionNotes ?? "";
              return (
                <div key={item.id} className="p-5 space-y-4">
                  <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-[#075B55]">
                          {item.ticketNumber}
                        </span>
                        <StatusBadge value={item.status} />
                        <span className="rounded-full border border-[#E4EAE5] bg-[#F4F5E9] px-2.5 py-0.5 text-[10px] font-semibold text-[#202C2B]">
                          {item.category}
                        </span>
                        <span className="rounded-full border border-[#E4EAE5] bg-white px-2.5 py-0.5 text-[10px] font-semibold text-[#84918D]">
                          {item.priority} PRIORITY
                        </span>
                      </div>
                      <h3 className="text-base font-bold text-[#202C2B]">{item.subject}</h3>
                      <p className="text-xs text-[#84918D]">
                        Submitted {formatDate(item.createdAt)}
                        {item.pageUrl ? ` · Page: ${item.pageUrl}` : ""}
                      </p>
                    </div>
                    <Link
                      href={`/organizations/${item.organization.id}`}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[#E4EAE5] bg-white px-3 py-2 text-xs font-semibold text-[#075B55] hover:bg-[#F4F5E9]"
                    >
                      <Building2 size={14} />
                      View gym profile
                    </Link>
                  </div>

                  <div className="rounded-xl border border-[#E4EAE5] bg-[#F4F5E9]/50 p-4 text-sm leading-relaxed text-[#202C2B] whitespace-pre-wrap">
                    {item.description}
                  </div>

                  <div className="grid gap-3 rounded-xl border border-[#E4EAE5] bg-white p-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
                    <div>
                      <p className="text-[#84918D]">Gym organization</p>
                      <p className="mt-1 font-semibold text-[#202C2B]">{item.organization.name}</p>
                    </div>
                    <div>
                      <p className="text-[#84918D]">Gym contact</p>
                      <p className="mt-1 flex items-center gap-1 font-medium text-[#202C2B]">
                        <Mail size={12} className="text-[#075B55]" />
                        {item.organization.email}
                      </p>
                      <p className="mt-0.5 flex items-center gap-1 text-[#84918D]">
                        <Phone size={12} />
                        {item.organization.phone}
                      </p>
                    </div>
                    <div>
                      <p className="text-[#84918D]">Location</p>
                      <p className="mt-1 flex items-center gap-1 font-medium text-[#202C2B]">
                        <MapPin size={12} className="text-[#075B55]" />
                        {[item.organization.city, item.organization.state].filter(Boolean).join(", ") || "—"}
                      </p>
                    </div>
                    <div>
                      <p className="text-[#84918D]">Submitted by</p>
                      <p className="mt-1 flex items-center gap-1 font-medium text-[#202C2B]">
                        <User size={12} className="text-[#075B55]" />
                        {item.submittedBy?.fullName ?? "Gym User"}
                      </p>
                      {item.submittedBy?.email && (
                        <p className="mt-0.5 text-[#84918D]">{item.submittedBy.email}</p>
                      )}
                    </div>
                  </div>

                  {canManage && (
                    <div className="flex flex-col gap-3 rounded-xl border border-[#E4EAE5] bg-[#F8FAF7] p-4 sm:flex-row sm:items-end">
                      <div className="w-full sm:w-48">
                        <label className="mb-1 block text-xs font-medium text-[#202C2B]">
                          Ticket status
                        </label>
                        <SelectInput
                          className="w-full"
                          value={currentStatus}
                          onChange={(event) =>
                            setDraftStatus((prev) => ({ ...prev, [item.id]: event.target.value }))
                          }
                        >
                          <option value="OPEN">OPEN</option>
                          <option value="IN_PROGRESS">IN PROGRESS</option>
                          <option value="RESOLVED">RESOLVED</option>
                          <option value="CLOSED">CLOSED</option>
                        </SelectInput>
                      </div>
                      <div className="flex-1">
                        <label className="mb-1 block text-xs font-medium text-[#202C2B]">
                          Resolution notes (visible to gym owner)
                        </label>
                        <TextInput
                          value={currentNotes}
                          onChange={(event) =>
                            setDraftNotes((prev) => ({ ...prev, [item.id]: event.target.value }))
                          }
                          placeholder="Add resolution notes or response for the gym owner…"
                        />
                      </div>
                      <PrimaryButton
                        disabled={savingId === item.id}
                        onClick={() => void saveUpdate(item)}
                      >
                        {savingId === item.id ? "Saving…" : "Update ticket"}
                      </PrimaryButton>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Panel>
    </>
  );
}
