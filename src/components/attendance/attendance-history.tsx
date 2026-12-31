"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  Search,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select";
import { StatusBadge } from "@/components/shared/status-badge";
import { AttendanceLog, Branch, Member, MembershipPlan } from "@/types/gym";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

type SortKey = "memberName" | "memberCode" | "checkInTime" | "method" | "status";

function AttSortHeader({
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

function calcDuration(inIso: string, outIso?: string): string {
  if (!outIso) return "Inside";
  const diff = Math.max(1, Math.round((new Date(outIso).getTime() - new Date(inIso).getTime()) / 60000));
  const h = Math.floor(diff / 60);
  const m = diff % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

export function AttendanceHistoryView({
  attendance,
  members,
  plans,
  branches = [],
}: {
  attendance: AttendanceLog[];
  members: Member[];
  plans: MembershipPlan[];
  branches?: Branch[];
}) {
  const [query, setQuery] = useState("");
  const [dateRange, setDateRange] = useState("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [branchFilter, setBranchFilter] = useState("all");
  const [planFilter, setPlanFilter] = useState("all");
  const [methodFilter, setMethodFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sortKey, setSortKey] = useState<SortKey>("checkInTime");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const memberMap = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);

  const planOptions = useMemo(() => {
    const names = new Set<string>(plans.map((p) => p.name).filter(Boolean));
    for (const m of members) {
      if (m.currentPlanName) names.add(m.currentPlanName);
    }
    for (const a of attendance) {
      if (a.planName && a.planName !== "Membership") names.add(a.planName);
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [plans, members, attendance]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const now = new Date();
    const toLocalDateStr = (d: Date) => {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, "0");
      const day = String(d.getDate()).padStart(2, "0");
      return `${y}-${m}-${day}`;
    };
    const todayStr = toLocalDateStr(now);
    const yesterdayStr = toLocalDateStr(new Date(now.getTime() - 86400000));
    const sevenDaysAgoStr = toLocalDateStr(new Date(now.getTime() - 6 * 86400000));
    const thirtyDaysAgoStr = toLocalDateStr(new Date(now.getTime() - 29 * 86400000));

    return attendance.filter((a) => {
      const mem = memberMap.get(a.memberId);
      const pName =
        (a.planName && a.planName !== "Membership" ? a.planName : undefined) ??
        mem?.currentPlanName ??
        "Standard";
      const rowDate = toLocalDateStr(new Date(a.checkInTime));

      if (branchFilter !== "all" && a.branchId !== branchFilter) return false;
      if (planFilter !== "all" && pName !== planFilter) return false;
      if (methodFilter !== "all" && a.method !== methodFilter) return false;

      if (statusFilter === "inside" && a.checkOutTime) return false;
      else if (statusFilter === "checked_out" && !a.checkOutTime) return false;
      else if (statusFilter === "granted" && !a.status.toLowerCase().includes("grant")) return false;
      else if (statusFilter === "denied" && !a.status.toLowerCase().includes("den")) return false;

      if (dateRange === "today" && rowDate !== todayStr) return false;
      if (dateRange === "yesterday" && rowDate !== yesterdayStr) return false;
      if (dateRange === "7d" && rowDate < sevenDaysAgoStr) return false;
      if (dateRange === "30d" && rowDate < thirtyDaysAgoStr) return false;
      if (dateRange === "custom") {
        if (fromDate && rowDate < fromDate) return false;
        if (toDate && rowDate > toDate) return false;
      }

      if (q && !a.memberName.toLowerCase().includes(q) && !a.memberCode.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [attendance, memberMap, query, dateRange, fromDate, toDate, branchFilter, planFilter, methodFilter, statusFilter]);

  const hasActiveFilters =
    Boolean(query.trim()) ||
    dateRange !== "all" ||
    branchFilter !== "all" ||
    planFilter !== "all" ||
    methodFilter !== "all" ||
    statusFilter !== "all";

  const clearFilters = () => {
    setQuery("");
    setDateRange("all");
    setFromDate("");
    setToDate("");
    setBranchFilter("all");
    setPlanFilter("all");
    setMethodFilter("all");
    setStatusFilter("all");
    setPage(1);
  };

  const sorted = useMemo(() => {
    return [...filtered].sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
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

  const exportCsv = () => {
    const headers = ["Member Name", "Member ID", "Plan", "Date", "Check-in Time", "Check-out Time", "Duration", "Method", "Status"];
    const rows = sorted.map((a) => {
      const mem = memberMap.get(a.memberId);
      return [
        `"${a.memberName}"`,
        a.memberCode,
        `"${a.planName ?? mem?.currentPlanName ?? ""}"`,
        a.checkInTime.slice(0, 10),
        a.checkInTime.slice(11, 16),
        a.checkOutTime ? a.checkOutTime.slice(11, 16) : "Inside",
        calcDuration(a.checkInTime, a.checkOutTime),
        a.method,
        a.status,
      ];
    });
    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "pulsefit-attendance-history.csv";
    link.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${sorted.length} attendance records to CSV`);
  };

  return (
    <div className="space-y-4">
      <div className="space-y-3 rounded-xl border border-[#E4EAE5] bg-white p-4">
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-12">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#A3ADA8]" />
            <Input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search member name or ID..."
              className="pl-9"
            />
          </div>
          <div className="lg:col-span-2">
            <SelectField
              aria-label="Date range"
              value={dateRange}
              onChange={(e) => {
                setDateRange(e.target.value);
                setPage(1);
              }}
              options={[
                { label: "All Dates", value: "all" },
                { label: "Today", value: "today" },
                { label: "Yesterday", value: "yesterday" },
                { label: "Last 7 Days", value: "7d" },
                { label: "Last 30 Days", value: "30d" },
                { label: "Custom Range", value: "custom" },
              ]}
            />
          </div>
          <div className="lg:col-span-2">
            <SelectField
              aria-label="Branch filter"
              value={branchFilter}
              onChange={(e) => {
                setBranchFilter(e.target.value);
                setPage(1);
              }}
              options={[
                { label: "All Branches", value: "all" },
                ...branches.map((b) => ({ label: b.name, value: b.id })),
              ]}
            />
          </div>
          <div className="lg:col-span-2">
            <SelectField
              aria-label="Membership plan"
              value={planFilter}
              onChange={(e) => {
                setPlanFilter(e.target.value);
                setPage(1);
              }}
              options={[
                { label: "All Plans", value: "all" },
                ...planOptions.map((name) => ({ label: name, value: name })),
              ]}
            />
          </div>
          <div className="lg:col-span-2">
            <SelectField
              aria-label="Check-in method"
              value={methodFilter}
              onChange={(e) => {
                setMethodFilter(e.target.value);
                setPage(1);
              }}
              options={[
                { label: "All Methods", value: "all" },
                { label: "Fingerprint", value: "Fingerprint" },
                { label: "Face Recognition", value: "Face Recognition" },
                { label: "QR Scan", value: "QR Scan" },
                { label: "Biometric Face-ID", value: "Biometric Face-ID" },
                { label: "Manual Desk", value: "Manual Desk" },
                { label: "RFID Card", value: "RFID Card" },
              ]}
            />
          </div>
          <div className="lg:col-span-2 flex gap-2">
            <SelectField
              aria-label="Attendance status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              options={[
                { label: "All Statuses", value: "all" },
                { label: "Currently Inside", value: "inside" },
                { label: "Checked Out", value: "checked_out" },
                { label: "Granted", value: "granted" },
                { label: "Denied", value: "denied" },
              ]}
              className="flex-1"
            />
            <Button variant="outline" size="icon" onClick={exportCsv} title="Export CSV">
              <Download className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {(dateRange === "custom" || hasActiveFilters) && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EEF2EA] pt-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              {dateRange === "custom" && (
                <>
                  <span className="font-medium text-[#6B7A74]">From:</span>
                  <Input
                    type="date"
                    value={fromDate}
                    onChange={(e) => {
                      setFromDate(e.target.value);
                      setPage(1);
                    }}
                    className="h-9 w-full sm:w-36 text-xs"
                  />
                  <span className="font-medium text-[#6B7A74]">To:</span>
                  <Input
                    type="date"
                    value={toDate}
                    onChange={(e) => {
                      setToDate(e.target.value);
                      setPage(1);
                    }}
                    className="h-9 w-full sm:w-36 text-xs"
                  />
                </>
              )}
              <span className="text-[#6B7A74]">
                Showing <strong>{filtered.length}</strong> of {attendance.length} records
              </span>
            </div>
            {hasActiveFilters && (
              <Button type="button" variant="ghost" size="sm" onClick={clearFilters} className="h-7 px-2.5 text-xs text-[#075B55]">
                Clear Filters
              </Button>
            )}
          </div>
        )}
      </div>

      <div className="rounded-xl border border-[#E4EAE5] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
        <div className="divide-y divide-[#EEF2EA] md:hidden">
          {paginated.length === 0 ? (
            <div className="px-4 py-12 text-center text-xs text-[#84918D]">
              No attendance logs match your filters.
            </div>
          ) : (
            paginated.map((a) => {
              const mem = memberMap.get(a.memberId);
              const inTime = new Date(a.checkInTime).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
              const outTime = a.checkOutTime
                ? new Date(a.checkOutTime).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })
                : "—";
              return (
                <div key={a.id} className="p-3.5 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <Link href={`/attendance/${a.memberId}`} className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[#202C2B]">{a.memberName}</p>
                      <p className="font-mono text-[11px] text-[#84918D]">
                        {a.memberCode} · {a.planName ?? mem?.currentPlanName ?? "—"}
                      </p>
                    </Link>
                    <StatusBadge status={a.status} />
                  </div>
                  <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#FAFBF9] px-3 py-2 text-xs">
                    <div>
                      <p className="text-[10px] text-[#84918D]">{formatDate(a.checkInTime.slice(0, 10))}</p>
                      <p className="font-mono font-medium text-[#202C2B]">{inTime} → {outTime}</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-[#84918D]">{a.method}</p>
                      <p className="font-mono font-semibold text-[#075B55]">{calcDuration(a.checkInTime, a.checkOutTime)}</p>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#E4EAE5] bg-[#EEF2EA] text-[11px] font-semibold uppercase tracking-wider text-[#84918D]">
                <th className="px-4 py-3 whitespace-nowrap">
                  <AttSortHeader label="Member Name" col="memberName" sortKey={sortKey} onSort={toggleSort} />
                </th>
                <th className="px-3 py-3 whitespace-nowrap">
                  <AttSortHeader label="Member ID" col="memberCode" sortKey={sortKey} onSort={toggleSort} />
                </th>
                <th className="px-3 py-3 whitespace-nowrap">Membership Plan</th>
                <th className="px-3 py-3 whitespace-nowrap">
                  <AttSortHeader label="Date" col="checkInTime" sortKey={sortKey} onSort={toggleSort} />
                </th>
                <th className="px-3 py-3 whitespace-nowrap">Check-in</th>
                <th className="px-3 py-3 whitespace-nowrap">Check-out</th>
                <th className="px-3 py-3 whitespace-nowrap">Duration</th>
                <th className="px-3 py-3 whitespace-nowrap">
                  <AttSortHeader label="Method" col="method" sortKey={sortKey} onSort={toggleSort} />
                </th>
                <th className="px-3 py-3 whitespace-nowrap">
                  <AttSortHeader label="Status" col="status" sortKey={sortKey} onSort={toggleSort} />
                </th>
                <th className="px-4 py-3 text-right whitespace-nowrap">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2EA]">
              {paginated.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-12 text-center text-xs text-[#84918D]">
                    No attendance logs match your filters.
                  </td>
                </tr>
              ) : (
                paginated.map((a) => {
                  const mem = memberMap.get(a.memberId);
                  const inTime = new Date(a.checkInTime).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
                  const outTime = a.checkOutTime
                    ? new Date(a.checkOutTime).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })
                    : "—";
                  return (
                    <tr key={a.id} className="transition-colors hover:bg-[#EEF2EA]">
                      <td className="px-4 py-3 text-xs font-semibold text-[#202C2B] whitespace-nowrap">
                        <Link href={`/attendance/${a.memberId}`} className="hover:text-[#075B55]">
                          {a.memberName}
                        </Link>
                      </td>
                      <td className="px-3 py-3 font-mono text-xs text-[#84918D] whitespace-nowrap">{a.memberCode}</td>
                      <td className="px-3 py-3 text-xs text-[#202C2B] whitespace-nowrap">
                        {a.planName ?? mem?.currentPlanName ?? "—"}
                      </td>
                      <td className="px-3 py-3 font-mono text-xs text-[#84918D] whitespace-nowrap">
                        {formatDate(a.checkInTime.slice(0, 10))}
                      </td>
                      <td className="px-3 py-3 font-mono text-xs whitespace-nowrap">{inTime}</td>
                      <td className="px-3 py-3 font-mono text-xs text-[#84918D] whitespace-nowrap">{outTime}</td>
                      <td className="px-3 py-3 font-mono text-xs font-medium whitespace-nowrap">
                        {calcDuration(a.checkInTime, a.checkOutTime)}
                      </td>
                      <td className="px-3 py-3 text-xs whitespace-nowrap">{a.method}</td>
                      <td className="px-3 py-3 whitespace-nowrap"><StatusBadge status={a.status} /></td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <Link href={`/attendance/${a.memberId}`}>
                          <Button size="icon" variant="ghost" title="View Member Attendance Profile">
                            <Eye className="h-3.5 w-3.5" />
                          </Button>
                        </Link>
                      </td>
                    </tr>
                  );
                })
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
    </div>
  );
}
