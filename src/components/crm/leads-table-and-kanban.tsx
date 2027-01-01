"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowUpDown,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit2,
  Eye,
  Kanban,
  List,
  Search,
  StickyNote,
  Trash2,
  UserCheck,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { StatusBadge } from "@/components/shared/status-badge";
import { LEAD_SOURCES } from "./lead-form";
import { useGymStore } from "@/store/useGymStore";
import { Lead, LeadStage } from "@/types/gym";
import { formatDate, formatINR, getLocalYmd } from "@/lib/format";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

export const ALL_LEAD_STAGES: LeadStage[] = [
  "New",
  "Contacted",
  "Interested",
  "Trial Scheduled",
  "Trial Completed",
  "Negotiation",
  "Converted",
  "Lost",
];

type SortKey = "fullName" | "interestPlan" | "source" | "assignedTo" | "stage" | "nextFollowUp";

function LeadSortHeader({
  label,
  col,
  sortKey,
  onSort,
}: {
  label: string;
  col: SortKey;
  sortKey: SortKey;
  onSort: (k: SortKey) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onSort(col)}
      className="inline-flex items-center gap-1 hover:text-[#202C2B] cursor-pointer"
    >
      {label}
      <ArrowUpDown className={cn("h-3 w-3", sortKey === col && "text-[#075B55]")} />
    </button>
  );
}

export function LeadsTableAndKanban({
  leads,
  staffNames,
  onEditLead,
}: {
  leads: Lead[];
  staffNames: string[];
  onEditLead: (lead: Lead) => void;
}) {
  const updateLeadStage = useGymStore((s) => s.updateLeadStage);
  const assignLeadStaff = useGymStore((s) => s.assignLeadStaff);
  const addLeadNote = useGymStore((s) => s.addLeadNote);
  const deleteLead = useGymStore((s) => s.deleteLead);

  const [viewMode, setViewMode] = useState<"kanban" | "table">("kanban");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [staffFilter, setStaffFilter] = useState("all");
  const [dateFilter, setDateFilter] = useState("all");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [draggedLeadId, setDraggedLeadId] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<LeadStage | null>(null);

  const [sortKey, setSortKey] = useState<SortKey>("fullName");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const [noteLead, setNoteLead] = useState<Lead | null>(null);
  const [noteBody, setNoteBody] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<Lead | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return leads.filter((l) => {
      if (statusFilter !== "all" && l.stage !== statusFilter) return false;
      if (sourceFilter !== "all" && l.source !== sourceFilter) return false;
      if (staffFilter !== "all" && l.assignedTo !== staffFilter) return false;
      if (dateFilter === "today" && l.createdAt !== getLocalYmd()) return false;
      if (dateFilter === "7d" && l.createdAt < getLocalYmd(-6)) return false;
      if (q) {
        if (
          !l.fullName.toLowerCase().includes(q) &&
          !l.phone.toLowerCase().includes(q) &&
          !l.email.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [leads, query, statusFilter, sourceFilter, staffFilter, dateFilter]);

  const sorted = useMemo(() => {
    return [...filtered].sort((a, b) => {
      const av = a[sortKey] ?? "";
      const bv = b[sortKey] ?? "";
      if (av < bv) return sortDir === "asc" ? -1 : 1;
      if (av > bv) return sortDir === "asc" ? 1 : -1;
      return 0;
    });
  }, [filtered, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginated = sorted.slice((safePage - 1) * pageSize, safePage * pageSize);

  const toggleSort = (k: SortKey) => {
    if (sortKey === k) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortKey(k);
      setSortDir("asc");
    }
  };

  const exportCsv = (subset: Lead[]) => {
    const headers = ["Lead Name", "Phone", "Email", "Interested Plan", "Source", "Assigned Staff", "Status", "Next Follow-up"];
    const rows = subset.map((l) => [
      `"${l.fullName}"`,
      `"${l.phone}"`,
      l.email,
      `"${l.interestPlan}"`,
      l.source,
      `"${l.assignedTo}"`,
      l.stage,
      l.nextFollowUp ?? "",
    ]);
    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "pulsefit-crm-leads.csv";
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${subset.length} leads to CSV`);
  };

  return (
    <div className="space-y-4">
      {/* Search, Filters & View Toggle */}
      <div className="flex flex-col gap-3 rounded-xl border border-[#E4EAE5] bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#A3ADA8]" />
            <Input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search lead by name, phone, or email..."
              className="pl-9"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-0.5 text-xs font-medium">
              <button
                type="button"
                onClick={() => setViewMode("kanban")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-3 py-1 transition-colors cursor-pointer",
                  viewMode === "kanban" ? "bg-white text-[#202C2B] shadow-xs" : "text-[#84918D]"
                )}
              >
                <Kanban className="h-3.5 w-3.5" />
                Kanban
              </button>
              <button
                type="button"
                onClick={() => setViewMode("table")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-3 py-1 transition-colors cursor-pointer",
                  viewMode === "table" ? "bg-white text-[#202C2B] shadow-xs" : "text-[#84918D]"
                )}
              >
                <List className="h-3.5 w-3.5" />
                Table
              </button>
            </div>

            <Button size="sm" variant="outline" onClick={() => exportCsv(filtered)}>
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <SelectField
            aria-label="Filter status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            options={[
              { label: "All Statuses", value: "all" },
              ...ALL_LEAD_STAGES.map((s) => ({ label: s, value: s })),
            ]}
          />
          <SelectField
            aria-label="Filter source"
            value={sourceFilter}
            onChange={(e) => {
              setSourceFilter(e.target.value);
              setPage(1);
            }}
            options={[
              { label: "All Sources", value: "all" },
              ...LEAD_SOURCES.map((s) => ({ label: s, value: s })),
            ]}
          />
          <SelectField
            aria-label="Filter staff"
            value={staffFilter}
            onChange={(e) => {
              setStaffFilter(e.target.value);
              setPage(1);
            }}
            options={[
              { label: "All Assigned Staff", value: "all" },
              ...staffNames.map((s) => ({ label: s, value: s })),
            ]}
          />
          <SelectField
            aria-label="Filter date"
            value={dateFilter}
            onChange={(e) => {
              setDateFilter(e.target.value);
              setPage(1);
            }}
            options={[
              { label: "All Inquiry Dates", value: "all" },
              { label: "Created Today (11 Dec)", value: "today" },
              { label: "Last 7 Days", value: "7d" },
            ]}
          />
        </div>
      </div>

      {/* KANBAN PIPELINE VIEW */}
      {viewMode === "kanban" ? (
        <div className="flex gap-3.5 overflow-x-auto pb-3">
          {ALL_LEAD_STAGES.map((stage) => {
            const stageLeads = filtered.filter((l) => l.stage === stage);
            const isDropTarget = dragOverStage === stage;

            return (
              <div
                key={stage}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverStage(stage);
                }}
                onDragLeave={() => setDragOverStage(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOverStage(null);
                  const leadId = draggedLeadId || e.dataTransfer.getData("text/plain");
                  if (leadId) {
                    updateLeadStage(leadId, stage);
                    toast.success(`Moved lead to ${stage}`);
                  }
                  setDraggedLeadId(null);
                }}
                className={cn(
                  "w-72 shrink-0 rounded-xl border bg-[#EEF2EA] p-3 transition-colors",
                  isDropTarget ? "border-[#075B55] bg-[#E8F3EF]" : "border-[#E4EAE5]"
                )}
              >
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#202C2B]">{stage}</span>
                  <span className="rounded-full border border-[#E4EAE5] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#84918D] tabular-nums">
                    {stageLeads.length}
                  </span>
                </div>

                <div className="space-y-2.5 min-h-[120px]">
                  {stageLeads.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-[#E4EAE5] py-8 text-center text-[11px] text-[#A3ADA8]">
                      Drop lead here
                    </div>
                  ) : (
                    stageLeads.map((lead) => (
                      <Card
                        key={lead.id}
                        draggable
                        onDragStart={(e) => {
                          setDraggedLeadId(lead.id);
                          e.dataTransfer.setData("text/plain", lead.id);
                        }}
                        className="p-3 cursor-grab active:cursor-grabbing hover:border-[#075B55] transition-colors"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <Link
                            href={`/crm/${lead.id}`}
                            className="text-sm font-semibold text-[#202C2B] hover:text-[#075B55]"
                          >
                            {lead.fullName}
                          </Link>
                          <span className="text-xs font-semibold text-[#075B55] tabular-nums">
                            {formatINR(lead.estimatedValue)}
                          </span>
                        </div>
                        <p className="mt-0.5 font-mono text-[11px] text-[#84918D]">{lead.phone}</p>
                        <p className="mt-1.5 text-xs font-medium text-[#202C2B]">{lead.interestPlan}</p>
                        <div className="mt-1.5 flex items-center justify-between text-[11px] text-[#84918D]">
                          <span>{lead.source}</span>
                          <span>{lead.assignedTo}</span>
                        </div>
                        {lead.nextFollowUp && (
                          <p className="mt-1.5 inline-flex items-center gap-1 rounded bg-[#EEF2EA] px-1.5 py-0.5 text-[10px] text-[#202C2B]">
                            <Calendar className="h-3 w-3 text-[#075B55]" />
                            Follow-up: {formatDate(lead.nextFollowUp)}
                          </p>
                        )}
                      </Card>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* TABLE VIEW */
        <div className="rounded-xl border border-[#E4EAE5] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
          {selectedIds.length > 0 && (
            <div className="flex items-center justify-between border-b border-[#A8D5C8] bg-[#E8F3EF] px-4 py-2.5 text-xs">
              <span className="font-semibold text-[#075B55]">{selectedIds.length} lead(s) selected</span>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => exportCsv(filtered.filter((l) => selectedIds.includes(l.id)))}
                >
                  <Download className="h-3.5 w-3.5" />
                  Export Selected
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setSelectedIds([])}>
                  Clear
                </Button>
              </div>
            </div>
          )}

          <div className="divide-y divide-[#EEF2EA] md:hidden">
            {paginated.length === 0 ? (
              <div className="px-4 py-12 text-center text-xs text-[#84918D]">
                No leads match your filters.
              </div>
            ) : (
              paginated.map((l) => (
                <div key={l.id} className="p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(l.id)}
                        onChange={() =>
                          setSelectedIds((prev) =>
                            prev.includes(l.id) ? prev.filter((x) => x !== l.id) : [...prev, l.id]
                          )
                        }
                        className="mt-1 h-5 w-5 shrink-0 accent-[#075B55] cursor-pointer"
                      />
                      <div className="min-w-0">
                        <Link href={`/crm/${l.id}`} className="block truncate text-sm font-semibold text-[#202C2B]">
                          {l.fullName}
                        </Link>
                        <p className="font-mono text-[11px] text-[#84918D]">{l.phone} · {l.source}</p>
                      </div>
                    </div>
                    <StatusBadge status={l.stage} />
                  </div>
                  <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#FAFBF9] px-3 py-2 text-xs">
                    <div>
                      <p className="text-[10px] text-[#84918D]">Interested Plan</p>
                      <p className="truncate font-medium text-[#202C2B]">{l.interestPlan}</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-[#84918D]">Next Follow-up</p>
                      <p className="font-mono font-medium text-[#202C2B]">{l.nextFollowUp ? formatDate(l.nextFollowUp) : "—"}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Link href={`/crm/${l.id}`} className="flex-1">
                      <Button size="sm" variant="outline" className="w-full"><Eye className="h-3.5 w-3.5" /> View</Button>
                    </Link>
                    <Button size="sm" variant="outline" onClick={() => onEditLead(l)}><Edit2 className="h-3.5 w-3.5" /></Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setNoteLead(l);
                        setNoteBody(l.notes);
                      }}
                    >
                      <StickyNote className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      size="icon"
                      variant="outline"
                      className="text-[#D96C6C]"
                      onClick={() => setDeleteTarget(l)}
                      title="Delete Lead"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#E4EAE5] bg-[#EEF2EA] text-[11px] font-semibold uppercase tracking-wider text-[#84918D]">
                  <th className="w-10 px-4 py-3">
                    <input
                      type="checkbox"
                      aria-label="Select all leads on page"
                      checked={paginated.length > 0 && paginated.every((l) => selectedIds.includes(l.id))}
                      onChange={() => {
                        const ids = paginated.map((l) => l.id);
                        if (ids.every((id) => selectedIds.includes(id))) {
                          setSelectedIds(selectedIds.filter((id) => !ids.includes(id)));
                        } else {
                          setSelectedIds(Array.from(new Set([...selectedIds, ...ids])));
                        }
                      }}
                      className="h-4 w-4 accent-[#075B55] cursor-pointer"
                    />
                  </th>
                  <th className="px-3 py-3 whitespace-nowrap">
                    <LeadSortHeader label="Lead Name" col="fullName" sortKey={sortKey} onSort={toggleSort} />
                  </th>
                  <th className="px-3 py-3 whitespace-nowrap">Phone &amp; Email</th>
                  <th className="px-3 py-3 whitespace-nowrap">
                    <LeadSortHeader label="Interested Plan" col="interestPlan" sortKey={sortKey} onSort={toggleSort} />
                  </th>
                  <th className="px-3 py-3 whitespace-nowrap">
                    <LeadSortHeader label="Source" col="source" sortKey={sortKey} onSort={toggleSort} />
                  </th>
                  <th className="px-3 py-3 whitespace-nowrap">
                    <LeadSortHeader label="Assigned Staff" col="assignedTo" sortKey={sortKey} onSort={toggleSort} />
                  </th>
                  <th className="px-3 py-3 whitespace-nowrap">
                    <LeadSortHeader label="Status" col="stage" sortKey={sortKey} onSort={toggleSort} />
                  </th>
                  <th className="px-3 py-3 whitespace-nowrap">Last Contacted</th>
                  <th className="px-3 py-3 whitespace-nowrap">
                    <LeadSortHeader label="Next Follow-up" col="nextFollowUp" sortKey={sortKey} onSort={toggleSort} />
                  </th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2EA]">
                {paginated.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-4 py-12 text-center text-xs text-[#84918D]">
                      No leads match your filters.
                    </td>
                  </tr>
                ) : (
                  paginated.map((l) => (
                    <tr key={l.id} className="transition-colors hover:bg-[#EEF2EA]">
                      <td className="px-4 py-3">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(l.id)}
                          onChange={() =>
                            setSelectedIds((prev) =>
                              prev.includes(l.id) ? prev.filter((x) => x !== l.id) : [...prev, l.id]
                            )
                          }
                          className="h-4 w-4 accent-[#075B55] cursor-pointer"
                        />
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <Link href={`/crm/${l.id}`} className="text-xs font-semibold text-[#202C2B] hover:text-[#075B55]">
                          {l.fullName}
                        </Link>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <p className="font-mono text-xs text-[#202C2B]">{l.phone}</p>
                        <p className="text-[11px] text-[#84918D]">{l.email}</p>
                      </td>
                      <td className="px-3 py-3 text-xs font-medium whitespace-nowrap">{l.interestPlan}</td>
                      <td className="px-3 py-3 text-xs text-[#84918D] whitespace-nowrap">{l.source}</td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <SelectField
                          aria-label={`Assign staff for ${l.fullName}`}
                          value={l.assignedTo}
                          onChange={(e) => {
                            assignLeadStaff(l.id, e.target.value);
                            toast.success(`Assigned ${l.fullName} to ${e.target.value}`);
                          }}
                          options={staffNames.map((s) => ({ label: s, value: s }))}
                          className="h-7 w-36 text-[11px]"
                        />
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <StatusBadge status={l.stage} />
                      </td>
                      <td className="px-3 py-3 font-mono text-xs text-[#84918D] whitespace-nowrap">
                        {l.lastContacted ? formatDate(l.lastContacted) : "—"}
                      </td>
                      <td className="px-3 py-3 font-mono text-xs text-[#84918D] whitespace-nowrap">
                        {l.nextFollowUp ? formatDate(l.nextFollowUp) : "—"}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <Link href={`/crm/${l.id}`}>
                            <Button size="icon" variant="ghost" title="Lead Profile"><Eye className="h-3.5 w-3.5" /></Button>
                          </Link>
                          <Button size="icon" variant="ghost" onClick={() => onEditLead(l)} title="Edit Lead">
                            <Edit2 className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={() => {
                              setNoteLead(l);
                              setNoteBody(l.notes);
                            }}
                            title="Add Note"
                          >
                            <StickyNote className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="text-[#D96C6C] hover:bg-[#F9EBEB]"
                            onClick={() => setDeleteTarget(l)}
                            title="Delete Lead"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="flex flex-col gap-2 border-t border-[#E4EAE5] px-4 py-3 text-xs text-[#84918D] sm:flex-row sm:items-center sm:justify-between">
            <span className="tabular-nums">
              Showing {sorted.length === 0 ? 0 : (safePage - 1) * pageSize + 1}–
              {Math.min(safePage * pageSize, sorted.length)} of {sorted.length}
            </span>
            <div className="flex items-center gap-1.5">
              <Button variant="outline" size="sm" disabled={safePage <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                <ChevronLeft className="h-3.5 w-3.5" />
              </Button>
              <span className="px-2 font-medium text-[#202C2B] tabular-nums">{safePage} / {totalPages}</span>
              <Button variant="outline" size="sm" disabled={safePage >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>
                <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Quick Note Modal */}
      <Dialog open={!!noteLead} onOpenChange={(o) => !o && setNoteLead(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Add Internal Note — {noteLead?.fullName}</DialogTitle>
            <DialogDescription>Updates lead notes &amp; activity log.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Textarea value={noteBody} onChange={(e) => setNoteBody(e.target.value)} rows={3} />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setNoteLead(null)}>Cancel</Button>
              <Button
                onClick={() => {
                  if (noteLead && noteBody.trim()) {
                    addLeadNote(noteLead.id, "Internal Staff Note", noteBody.trim());
                    toast.success("Lead note saved");
                    setNoteLead(null);
                  }
                }}
              >
                <UserCheck className="h-3.5 w-3.5" />
                Save Note
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <Dialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete Lead?</DialogTitle>
            <DialogDescription>
              Are you sure you want to remove <strong>{deleteTarget?.fullName}</strong> from your CRM pipeline?
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>Cancel</Button>
            <Button
              variant="destructive"
              onClick={() => {
                if (deleteTarget) {
                  deleteLead(deleteTarget.id);
                  toast.success(`Deleted lead ${deleteTarget.fullName}`);
                  setDeleteTarget(null);
                }
              }}
            >
              Delete
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
