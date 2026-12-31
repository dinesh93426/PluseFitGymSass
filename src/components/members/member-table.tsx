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
  Dumbbell,
  Edit2,
  Eye,
  MessageSquare,
  MoreHorizontal,
  PauseCircle,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { MembershipBadge } from "./membership-badge";
import { Member } from "@/types/gym";
import { formatDate, getInitials } from "@/lib/format";
import { cn } from "@/lib/utils";

type SortKey = "memberCode" | "fullName" | "currentPlanName" | "joinDate" | "planEndDate" | "status";

function SortHeader({
  label,
  colKey,
  sortKey,
  onSort,
}: {
  label: string;
  colKey: SortKey;
  sortKey: SortKey;
  onSort: (key: SortKey) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onSort(colKey)}
      className="inline-flex items-center gap-1 hover:text-[#202C2B] cursor-pointer"
    >
      {label}
      <ArrowUpDown className={cn("h-3 w-3", sortKey === colKey && "text-[#075B55]")} />
    </button>
  );
}

export function MemberTable({
  members,
  selectedIds,
  onSelectionChange,
  onBulkExport,
  onBulkWhatsApp,
  onEdit,
  onRenew,
  onFreeze,
  onTransfer,
  onChangeTrainer,
  onUpdateStatus,
  onDelete,
}: {
  members: Member[];
  selectedIds: string[];
  onSelectionChange: (ids: string[]) => void;
  onBulkExport: (ids: string[]) => void;
  onBulkWhatsApp: (ids: string[]) => void;
  onEdit: (m: Member) => void;
  onRenew: (m: Member) => void;
  onFreeze: (m: Member) => void;
  onTransfer: (m: Member) => void;
  onChangeTrainer: (m: Member) => void;
  onUpdateStatus: (m: Member) => void;
  onDelete: (m: Member) => void;
}) {
  const [sortKey, setSortKey] = useState<SortKey>("joinDate");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const sorted = useMemo(() => {
    return [...members].sort((a, b) => {
      const av = a[sortKey] ?? "";
      const bv = b[sortKey] ?? "";
      if (av < bv) return sortDir === "asc" ? -1 : 1;
      if (av > bv) return sortDir === "asc" ? 1 : -1;
      return 0;
    });
  }, [members, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginated = sorted.slice((safePage - 1) * pageSize, safePage * pageSize);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortKey(key);
      setSortDir("asc");
    }
  };

  const pageIds = paginated.map((m) => m.id);
  const allPageSelected = pageIds.length > 0 && pageIds.every((id) => selectedIds.includes(id));

  const toggleAllOnPage = () => {
    if (allPageSelected) {
      onSelectionChange(selectedIds.filter((id) => !pageIds.includes(id)));
    } else {
      onSelectionChange(Array.from(new Set([...selectedIds, ...pageIds])));
    }
  };

  const toggleOne = (id: string) => {
    if (selectedIds.includes(id)) {
      onSelectionChange(selectedIds.filter((x) => x !== id));
    } else {
      onSelectionChange([...selectedIds, id]);
    }
  };

  return (
    <div className="rounded-xl border border-[#E4EAE5] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
      {/* Bulk Selection Action Bar */}
      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#A8D5C8] bg-[#E8F3EF] px-4 py-2.5 text-xs">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-[#075B55] tabular-nums">
              {selectedIds.length} member{selectedIds.length > 1 ? "s" : ""} selected
            </span>
            <button
              type="button"
              onClick={() => onSelectionChange([])}
              className="text-[#84918D] underline hover:text-[#202C2B] cursor-pointer"
            >
              Clear
            </button>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => onBulkExport(selectedIds)}>
              <Download className="h-3.5 w-3.5" />
              Bulk Export CSV
            </Button>
            <Button size="sm" onClick={() => onBulkWhatsApp(selectedIds)}>
              <MessageSquare className="h-3.5 w-3.5" />
              Bulk WhatsApp
            </Button>
          </div>
        </div>
      )}

      {/* Mobile Member Cards */}
      <div className="divide-y divide-[#EEF2EA] md:hidden">
        {paginated.length === 0 ? (
          <div className="px-4 py-12 text-center">
            <p className="text-sm font-medium text-[#202C2B]">No members match your criteria</p>
            <p className="mt-1 text-xs text-[#84918D]">
              Try adjusting the segmentation pill, search query, or branch selector.
            </p>
          </div>
        ) : (
          paginated.map((m) => {
            const isSelected = selectedIds.includes(m.id);
            return (
              <div
                key={m.id}
                className={cn("p-3.5 space-y-3 transition-colors", isSelected && "bg-[#E8F3EF]")}
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <input
                      type="checkbox"
                      aria-label={`Select ${m.fullName}`}
                      checked={isSelected}
                      onChange={() => toggleOne(m.id)}
                      className="mt-1.5 h-5 w-5 shrink-0 rounded border-[#D6E1DA] accent-[#075B55] cursor-pointer"
                    />
                    <Link href={`/members/${m.id}`} className="flex items-center gap-2.5 min-w-0">
                      {m.avatarUrl ? (
                        <Image
                          src={m.avatarUrl}
                          alt={m.fullName}
                          width={36}
                          height={36}
                          unoptimized
                          className="h-9 w-9 shrink-0 rounded-full border border-[#E4EAE5] object-cover"
                        />
                      ) : (
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#E8F3EF] text-xs font-semibold text-[#075B55]">
                          {getInitials(m.fullName)}
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[#202C2B]">{m.fullName}</p>
                        <p className="font-mono text-[11px] text-[#84918D]">{m.memberCode} · {m.phone}</p>
                      </div>
                    </Link>
                  </div>
                  <MembershipBadge status={m.status} />
                </div>

                <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#FAFBF9] px-3 py-2 text-xs">
                  <div className="min-w-0">
                    <p className="text-[10px] text-[#84918D]">Plan</p>
                    <p className="truncate font-medium text-[#202C2B]">{m.currentPlanName}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-[#84918D]">Expiry Date</p>
                    <p className="font-mono font-medium text-[#202C2B]">{formatDate(m.planEndDate)}</p>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <Link href={`/members/${m.id}`} className="flex-1">
                    <Button size="sm" variant="outline" className="w-full">
                      <Eye className="h-3.5 w-3.5" />
                      Profile
                    </Button>
                  </Link>
                  <Button size="sm" variant="outline" onClick={() => onEdit(m)}>
                    <Edit2 className="h-3.5 w-3.5" />
                    Edit
                  </Button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button size="icon" variant="outline" title="More Actions">
                        <MoreHorizontal className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent className="w-48">
                      <DropdownMenuItem onClick={() => onRenew(m)}>
                        <RefreshCw className="h-3.5 w-3.5 text-[#075B55]" />
                        Renew Membership
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => onFreeze(m)}>
                        <PauseCircle className="h-3.5 w-3.5 text-[#6D9FC4]" />
                        Freeze Membership
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => onTransfer(m)}>
                        <ArrowLeftRight className="h-3.5 w-3.5 text-[#84918D]" />
                        Transfer Membership
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => onChangeTrainer(m)}>
                        <Dumbbell className="h-3.5 w-3.5 text-[#075B55]" />
                        Change Trainer
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => onUpdateStatus(m)}>
                        <ShieldCheck className="h-3.5 w-3.5 text-[#27845C]" />
                        Update Status
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        onClick={() => onDelete(m)}
                        className="text-[#D96C6C] focus:bg-[#F9EBEB] focus:text-[#D96C6C]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete Member
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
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
              <th className="w-10 px-4 py-3">
                <input
                  type="checkbox"
                  aria-label="Select all members on page"
                  checked={allPageSelected}
                  onChange={toggleAllOnPage}
                  className="h-4 w-4 rounded border-[#D6E1DA] accent-[#075B55] cursor-pointer"
                />
              </th>
              <th className="px-3 py-3 whitespace-nowrap">
                <SortHeader label="Member ID" colKey="memberCode" sortKey={sortKey} onSort={toggleSort} />
              </th>
              <th className="px-3 py-3 whitespace-nowrap">
                <SortHeader label="Member" colKey="fullName" sortKey={sortKey} onSort={toggleSort} />
              </th>
              <th className="px-3 py-3 whitespace-nowrap">Phone &amp; Email</th>
              <th className="px-3 py-3 whitespace-nowrap">
                <SortHeader label="Plan" colKey="currentPlanName" sortKey={sortKey} onSort={toggleSort} />
              </th>
              <th className="px-3 py-3 whitespace-nowrap">
                <SortHeader label="Joining Date" colKey="joinDate" sortKey={sortKey} onSort={toggleSort} />
              </th>
              <th className="px-3 py-3 whitespace-nowrap">
                <SortHeader label="Expiry Date" colKey="planEndDate" sortKey={sortKey} onSort={toggleSort} />
              </th>
              <th className="px-3 py-3 whitespace-nowrap">
                <SortHeader label="Status" colKey="status" sortKey={sortKey} onSort={toggleSort} />
              </th>
              <th className="px-4 py-3 text-right whitespace-nowrap">Actions</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-[#EEF2EA]">
            {paginated.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-14 text-center">
                  <p className="text-sm font-medium text-[#202C2B]">No members match your criteria</p>
                  <p className="mt-1 text-xs text-[#84918D]">
                    Try adjusting the segmentation pill, search query, or branch selector.
                  </p>
                </td>
              </tr>
            ) : (
              paginated.map((m) => {
                const isSelected = selectedIds.includes(m.id);
                return (
                  <tr
                    key={m.id}
                    className={cn(
                      "transition-colors hover:bg-[#EEF2EA]",
                      isSelected && "bg-[#E8F3EF]"
                    )}
                  >
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        aria-label={`Select ${m.fullName}`}
                        checked={isSelected}
                        onChange={() => toggleOne(m.id)}
                        className="h-4 w-4 rounded border-[#D6E1DA] accent-[#075B55] cursor-pointer"
                      />
                    </td>
                    <td className="px-3 py-3 font-mono text-xs font-semibold text-[#202C2B] whitespace-nowrap">
                      <Link href={`/members/${m.id}`} className="hover:text-[#075B55]">
                        {m.memberCode}
                      </Link>
                    </td>
                    <td className="px-3 py-3">
                      <Link href={`/members/${m.id}`} className="group flex items-center gap-2.5">
                        {m.avatarUrl ? (
                          <Image
                            src={m.avatarUrl}
                            alt={m.fullName}
                            width={32}
                            height={32}
                            unoptimized
                            className="h-8 w-8 shrink-0 rounded-full border border-[#E4EAE5] object-cover"
                          />
                        ) : (
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#E8F3EF] text-[11px] font-semibold text-[#075B55]">
                            {getInitials(m.fullName)}
                          </div>
                        )}
                        <span className="font-medium text-[#202C2B] group-hover:text-[#075B55] whitespace-nowrap">
                          {m.fullName}
                        </span>
                      </Link>
                    </td>
                    <td className="px-3 py-3">
                      <p className="font-mono text-xs text-[#202C2B] whitespace-nowrap">{m.phone}</p>
                      <p className="text-[11px] text-[#84918D] truncate max-w-[180px]">{m.email}</p>
                    </td>
                    <td className="px-3 py-3 text-xs font-medium text-[#202C2B] whitespace-nowrap">
                      {m.currentPlanName}
                    </td>
                    <td className="px-3 py-3 font-mono text-xs text-[#84918D] whitespace-nowrap">
                      {formatDate(m.joinDate)}
                    </td>
                    <td className="px-3 py-3 font-mono text-xs text-[#84918D] whitespace-nowrap">
                      {formatDate(m.planEndDate)}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <MembershipBadge status={m.status} />
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <Link href={`/members/${m.id}`}>
                          <Button size="icon" variant="ghost" title="View Member Profile">
                            <Eye className="h-3.5 w-3.5" />
                          </Button>
                        </Link>
                        <Button size="icon" variant="ghost" onClick={() => onEdit(m)} title="Edit Member">
                          <Edit2 className="h-3.5 w-3.5" />
                        </Button>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button size="icon" variant="ghost" title="More Actions">
                              <MoreHorizontal className="h-3.5 w-3.5" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent className="w-48">
                            <DropdownMenuItem onClick={() => onRenew(m)}>
                              <RefreshCw className="h-3.5 w-3.5 text-[#075B55]" />
                              Renew Membership
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => onFreeze(m)}>
                              <PauseCircle className="h-3.5 w-3.5 text-[#6D9FC4]" />
                              Freeze Membership
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => onTransfer(m)}>
                              <ArrowLeftRight className="h-3.5 w-3.5 text-[#84918D]" />
                              Transfer Membership
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => onChangeTrainer(m)}>
                              <Dumbbell className="h-3.5 w-3.5 text-[#075B55]" />
                              Change Trainer
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => onUpdateStatus(m)}>
                              <ShieldCheck className="h-3.5 w-3.5 text-[#27845C]" />
                              Update Status
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              onClick={() => onDelete(m)}
                              className="text-[#D96C6C] focus:bg-[#F9EBEB] focus:text-[#D96C6C]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Delete Member
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Footer */}
      <div className="flex flex-col gap-2 border-t border-[#E4EAE5] px-4 py-3 text-xs text-[#84918D] sm:flex-row sm:items-center sm:justify-between">
        <span className="tabular-nums">
          Showing {sorted.length === 0 ? 0 : (safePage - 1) * pageSize + 1}–
          {Math.min(safePage * pageSize, sorted.length)} of {sorted.length} members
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
            Page {safePage} of {totalPages}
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
