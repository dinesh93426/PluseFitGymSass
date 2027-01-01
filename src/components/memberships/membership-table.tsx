"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  ArrowLeftRight,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  PauseCircle,
  RefreshCw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/shared/status-badge";
import { MembershipBadge } from "@/components/members/membership-badge";
import { getRemainingDays } from "./membership-stats";
import { Member, MembershipPlan } from "@/types/gym";
import { formatDate, formatINR, getInitials } from "@/lib/format";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

type SortCol = "memberCode" | "fullName" | "currentPlanName" | "planStartDate" | "planEndDate" | "status";

function MembershipSortHeader({
  label,
  col,
  sortCol,
  onSort,
}: {
  label: string;
  col: SortCol;
  sortCol: SortCol;
  onSort: (c: SortCol) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onSort(col)}
      className="inline-flex items-center gap-1 hover:text-[#202C2B] cursor-pointer"
    >
      {label}
      <ArrowUpDown className={cn("h-3 w-3", sortCol === col && "text-[#075B55]")} />
    </button>
  );
}

export function MembershipTable({
  members,
  plans,
  onRenew,
  onFreeze,
  onTransfer,
}: {
  members: Member[];
  plans: MembershipPlan[];
  onRenew: (m: Member) => void;
  onFreeze: (m: Member) => void;
  onTransfer: (m: Member) => void;
}) {
  const [sortCol, setSortCol] = useState<SortCol>("planEndDate");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const planPriceMap = useMemo(
    () => new Map(plans.map((p) => [p.id, p.priceInr])),
    [plans]
  );

  const sorted = useMemo(() => {
    return [...members].sort((a, b) => {
      const av = a[sortCol] ?? "";
      const bv = b[sortCol] ?? "";
      if (av < bv) return sortDir === "asc" ? -1 : 1;
      if (av > bv) return sortDir === "asc" ? 1 : -1;
      return 0;
    });
  }, [members, sortCol, sortDir]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginated = sorted.slice((safePage - 1) * pageSize, safePage * pageSize);

  const toggleSort = (col: SortCol) => {
    if (sortCol === col) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortCol(col);
      setSortDir("asc");
    }
  };

  const handleExport = () => {
    const headers = ["Membership ID", "Member Name", "Plan", "Start Date", "Expiry Date", "Remaining Days", "Amount (INR)", "Payment Status", "Status"];
    const rows = sorted.map((m) => [
      `MS-${m.memberCode.split("-")[1] ?? m.memberCode}`,
      `"${m.fullName}"`,
      `"${m.currentPlanName}"`,
      m.planStartDate,
      m.planEndDate,
      getRemainingDays(m.planEndDate),
      planPriceMap.get(m.currentPlanId) ?? 1000,
      m.paymentStatus ?? "Paid",
      m.status,
    ]);
    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "pulsefit-memberships.csv";
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${sorted.length} memberships to CSV`);
  };

  return (
    <div className="rounded-xl border border-[#E4EAE5] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
      <div className="flex items-center justify-between border-b border-[#E4EAE5] px-4 py-3">
        <p className="text-xs font-medium text-[#84918D] tabular-nums">
          {sorted.length} membership record{sorted.length !== 1 ? "s" : ""}
        </p>
        <Button size="sm" variant="outline" onClick={handleExport}>
          <Download className="h-3.5 w-3.5" />
          Export CSV
        </Button>
      </div>

      {/* Mobile Membership Cards */}
      <div className="divide-y divide-[#EEF2EA] md:hidden">
        {paginated.length === 0 ? (
          <div className="px-4 py-12 text-center text-xs text-[#84918D]">
            No memberships match your active filters.
          </div>
        ) : (
          paginated.map((m) => {
            const msCode = `MS-${m.memberCode.split("-")[1] ?? m.memberCode}`;
            const remDays = getRemainingDays(m.planEndDate);
            const planAmount = m.membershipHistory[0]?.amountPaid ?? planPriceMap.get(m.currentPlanId) ?? 1000;
            const payStatus = m.pendingDue > 0 ? "Pending" : (m.paymentStatus ?? "Paid");
            return (
              <div key={m.id} className="p-3.5 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <Link href={`/memberships/${m.id}`} className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[#202C2B]">{m.fullName}</p>
                    <p className="font-mono text-[11px] text-[#84918D]">{msCode} · {m.currentPlanName}</p>
                  </Link>
                  <MembershipBadge status={m.status} />
                </div>
                <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#FAFBF9] px-3 py-2 text-xs">
                  <div>
                    <p className="text-[10px] text-[#84918D]">Expiry</p>
                    <p className="font-mono font-medium text-[#202C2B]">{formatDate(m.planEndDate)}</p>
                    <p className={cn("text-[10px] font-semibold", remDays <= 0 ? "text-[#D96C6C]" : remDays <= 7 ? "text-[#B88D1B]" : "text-[#27845C]")}>
                      {remDays < 0 ? `${Math.abs(remDays)}d overdue` : remDays === 0 ? "Expires today" : `${remDays}d left`}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-[#84918D]">Amount &amp; Payment</p>
                    <p className="font-semibold tabular-nums text-[#202C2B]">{formatINR(planAmount)}</p>
                    <div className="mt-0.5"><StatusBadge status={payStatus} /></div>
                  </div>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  <Link href={`/memberships/${m.id}`} className="col-span-1">
                    <Button size="sm" variant="outline" className="w-full px-2" title="View Details">
                      <Eye className="h-3.5 w-3.5" />
                    </Button>
                  </Link>
                  <Button size="sm" variant="outline" className="col-span-1 px-2" onClick={() => onRenew(m)} title="Renew">
                    <RefreshCw className="h-3.5 w-3.5 text-[#075B55]" />
                  </Button>
                  <Button size="sm" variant="outline" className="col-span-1 px-2" onClick={() => onFreeze(m)} title="Freeze">
                    <PauseCircle className="h-3.5 w-3.5 text-[#6D9FC4]" />
                  </Button>
                  <Button size="sm" variant="outline" className="col-span-1 px-2" onClick={() => onTransfer(m)} title="Transfer">
                    <ArrowLeftRight className="h-3.5 w-3.5 text-[#84918D]" />
                  </Button>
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
                <MembershipSortHeader label="Membership ID" col="memberCode" sortCol={sortCol} onSort={toggleSort} />
              </th>
              <th className="px-3 py-3 whitespace-nowrap">
                <MembershipSortHeader label="Member" col="fullName" sortCol={sortCol} onSort={toggleSort} />
              </th>
              <th className="px-3 py-3 whitespace-nowrap">
                <MembershipSortHeader label="Plan" col="currentPlanName" sortCol={sortCol} onSort={toggleSort} />
              </th>
              <th className="px-3 py-3 whitespace-nowrap">
                <MembershipSortHeader label="Start Date" col="planStartDate" sortCol={sortCol} onSort={toggleSort} />
              </th>
              <th className="px-3 py-3 whitespace-nowrap">
                <MembershipSortHeader label="Expiry Date" col="planEndDate" sortCol={sortCol} onSort={toggleSort} />
              </th>
              <th className="px-3 py-3 whitespace-nowrap">Remaining</th>
              <th className="px-3 py-3 whitespace-nowrap">Amount</th>
              <th className="px-3 py-3 whitespace-nowrap">Payment</th>
              <th className="px-3 py-3 whitespace-nowrap">
                <MembershipSortHeader label="Status" col="status" sortCol={sortCol} onSort={toggleSort} />
              </th>
              <th className="px-4 py-3 text-right whitespace-nowrap">Actions</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-[#EEF2EA]">
            {paginated.length === 0 ? (
              <tr>
                <td colSpan={10} className="px-4 py-12 text-center text-xs text-[#84918D]">
                  No memberships match your active filters.
                </td>
              </tr>
            ) : (
              paginated.map((m) => {
                const msCode = `MS-${m.memberCode.split("-")[1] ?? m.memberCode}`;
                const remDays = getRemainingDays(m.planEndDate);
                const planAmount = m.membershipHistory[0]?.amountPaid ?? planPriceMap.get(m.currentPlanId) ?? 1000;
                const payStatus = m.pendingDue > 0 ? "Pending" : (m.paymentStatus ?? "Paid");

                return (
                  <tr key={m.id} className="transition-colors hover:bg-[#EEF2EA]">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-[#202C2B] whitespace-nowrap">
                      <Link href={`/memberships/${m.id}`} className="hover:text-[#075B55]">
                        {msCode}
                      </Link>
                    </td>
                    <td className="px-3 py-3">
                      <Link href={`/memberships/${m.id}`} className="group flex items-center gap-2.5">
                        {m.avatarUrl ? (
                          <Image
                            src={m.avatarUrl}
                            alt={m.fullName}
                            width={30}
                            height={30}
                            unoptimized
                            className="h-7 w-7 rounded-full object-cover border border-[#E4EAE5]"
                          />
                        ) : (
                          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#E8F3EF] text-[10px] font-semibold text-[#075B55]">
                            {getInitials(m.fullName)}
                          </div>
                        )}
                        <span className="text-xs font-medium text-[#202C2B] group-hover:text-[#075B55] whitespace-nowrap">
                          {m.fullName}
                        </span>
                      </Link>
                    </td>
                    <td className="px-3 py-3 text-xs font-medium text-[#202C2B] whitespace-nowrap">
                      {m.currentPlanName}
                    </td>
                    <td className="px-3 py-3 font-mono text-xs text-[#84918D] whitespace-nowrap">
                      {formatDate(m.planStartDate)}
                    </td>
                    <td className="px-3 py-3 font-mono text-xs text-[#84918D] whitespace-nowrap">
                      {formatDate(m.planEndDate)}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <span
                        className={cn(
                          "font-mono text-xs font-semibold tabular-nums",
                          remDays <= 0
                            ? "text-[#D96C6C]"
                            : remDays <= 7
                              ? "text-[#B88D1B]"
                              : "text-[#27845C]"
                        )}
                      >
                        {remDays < 0 ? `${Math.abs(remDays)}d overdue` : remDays === 0 ? "Expires today" : `${remDays}d left`}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-xs font-semibold text-[#202C2B] tabular-nums whitespace-nowrap">
                      {formatINR(planAmount)}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <StatusBadge status={payStatus} />
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <MembershipBadge status={m.status} />
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <Link href={`/memberships/${m.id}`}>
                          <Button size="icon" variant="ghost" title="View Membership Details">
                            <Eye className="h-3.5 w-3.5" />
                          </Button>
                        </Link>
                        <Button size="icon" variant="ghost" onClick={() => onRenew(m)} title="Renew">
                          <RefreshCw className="h-3.5 w-3.5 text-[#075B55]" />
                        </Button>
                        <Button size="icon" variant="ghost" onClick={() => onFreeze(m)} title="Freeze">
                          <PauseCircle className="h-3.5 w-3.5 text-[#6D9FC4]" />
                        </Button>
                        <Button size="icon" variant="ghost" onClick={() => onTransfer(m)} title="Transfer Branch">
                          <ArrowLeftRight className="h-3.5 w-3.5 text-[#84918D]" />
                        </Button>
                      </div>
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
          <Button
            variant="outline"
            size="sm"
            disabled={safePage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </Button>
          <span className="px-2 font-medium text-[#202C2B] tabular-nums">
            {safePage} / {totalPages}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={safePage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </div>
  );
}
