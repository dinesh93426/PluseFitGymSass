"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  MoreHorizontal,
  RotateCcw,
  Search,
  User,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { StatusBadge } from "@/components/shared/status-badge";
import { PaymentTransaction } from "@/types/gym";
import { formatDate, formatINR } from "@/lib/format";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

type SortCol = "receiptNo" | "memberName" | "amount" | "date" | "status";

function TxnSortHeader({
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

function daysAgo(iso: string): number {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 999;
  const now = new Date();
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const dUtc = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  return Math.floor((todayUtc - dUtc) / (1000 * 60 * 60 * 24));
}

export function TransactionsTableView({
  payments,
  onPreviewReceipt,
  onInitiateRefund,
}: {
  payments: PaymentTransaction[];
  onPreviewReceipt: (p: PaymentTransaction) => void;
  onInitiateRefund: (p: PaymentTransaction) => void;
}) {
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [methodFilter, setMethodFilter] = useState("all");
  const [dateFilter, setDateFilter] = useState("all");
  const [amountFilter, setAmountFilter] = useState("all");
  const [sortCol, setSortCol] = useState<SortCol>("date");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return payments.filter((p) => {
      if (statusFilter !== "all" && p.status !== statusFilter) return false;
      if (methodFilter !== "all" && p.method !== methodFilter) return false;
      if (dateFilter === "today" && daysAgo(p.date) !== 0) return false;
      if (dateFilter === "7d" && daysAgo(p.date) > 7) return false;
      if (dateFilter === "dec" && !p.date.startsWith("2026-12")) return false;
      if (amountFilter === "lt5k" && p.amount >= 5000) return false;
      if (amountFilter === "5k_15k" && (p.amount < 5000 || p.amount > 15000)) return false;
      if (amountFilter === "gt15k" && p.amount <= 15000) return false;
      if (q) {
        if (
          !p.memberName.toLowerCase().includes(q) &&
          !p.receiptNo.toLowerCase().includes(q) &&
          !p.referenceId.toLowerCase().includes(q) &&
          !p.planName.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [payments, query, statusFilter, methodFilter, dateFilter, amountFilter]);

  const sorted = useMemo(() => {
    return [...filtered].sort((a, b) => {
      const av = a[sortCol];
      const bv = b[sortCol];
      if (av < bv) return sortDir === "asc" ? -1 : 1;
      if (av > bv) return sortDir === "asc" ? 1 : -1;
      return 0;
    });
  }, [filtered, sortCol, sortDir]);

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

  const exportCsv = () => {
    const headers = ["Transaction ID", "Member Name", "Plan", "Amount (INR)", "GST (INR)", "Method", "Date", "Status", "Ref ID"];
    const rows = sorted.map((p) => [
      p.receiptNo,
      `"${p.memberName}"`,
      `"${p.planName}"`,
      p.amount,
      p.gstAmount,
      p.method,
      p.date,
      p.status,
      p.referenceId,
    ]);
    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "pulsefit-transactions.csv";
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${sorted.length} transactions to CSV`);
  };

  return (
    <div className="space-y-4">
      {/* Filter Bar */}
      <div className="grid grid-cols-1 gap-2.5 rounded-xl border border-[#E4EAE5] bg-white p-4 sm:grid-cols-2 lg:grid-cols-12">
        <div className="relative lg:col-span-4">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#A3ADA8]" />
          <Input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            placeholder="Search member name, receipt ID, or ref..."
            className="pl-9"
          />
        </div>
        <div className="lg:col-span-2">
          <SelectField
            aria-label="Date range filter"
            value={dateFilter}
            onChange={(e) => {
              setDateFilter(e.target.value);
              setPage(1);
            }}
            options={[
              { label: "All Dates", value: "all" },
              { label: "Today (11 Dec)", value: "today" },
              { label: "Last 7 Days", value: "7d" },
              { label: "December 2026", value: "dec" },
            ]}
          />
        </div>
        <div className="lg:col-span-2">
          <SelectField
            aria-label="Status filter"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            options={[
              { label: "All Statuses", value: "all" },
              { label: "Paid", value: "Paid" },
              { label: "Partially Paid", value: "Partially Paid" },
              { label: "Pending", value: "Pending" },
              { label: "Overdue", value: "Overdue" },
              { label: "Refunded", value: "Refunded" },
            ]}
          />
        </div>
        <div className="lg:col-span-2">
          <SelectField
            aria-label="Method filter"
            value={methodFilter}
            onChange={(e) => {
              setMethodFilter(e.target.value);
              setPage(1);
            }}
            options={[
              { label: "All Methods", value: "all" },
              { label: "UPI", value: "UPI" },
              { label: "Razorpay", value: "Razorpay" },
              { label: "Credit/Debit Card", value: "Credit/Debit Card" },
              { label: "Cash", value: "Cash" },
              { label: "Bank Transfer", value: "Bank Transfer" },
            ]}
          />
        </div>
        <div className="lg:col-span-2 flex gap-2">
          <SelectField
            aria-label="Amount filter"
            value={amountFilter}
            onChange={(e) => {
              setAmountFilter(e.target.value);
              setPage(1);
            }}
            options={[
              { label: "Any Amount", value: "all" },
              { label: "< ₹5,000", value: "lt5k" },
              { label: "₹5K – ₹15K", value: "5k_15k" },
              { label: "> ₹15,000", value: "gt15k" },
            ]}
            className="flex-1"
          />
          <Button variant="outline" size="icon" onClick={exportCsv} title="Export CSV">
            <Download className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Table / Mobile Cards */}
      <div className="rounded-xl border border-[#E4EAE5] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
        <div className="divide-y divide-[#EEF2EA] md:hidden">
          {paginated.length === 0 ? (
            <div className="px-4 py-12 text-center text-xs text-[#84918D]">
              No transactions match the selected filters.
            </div>
          ) : (
            paginated.map((p) => (
              <div key={p.id} className="p-3.5 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Link href={`/payments/${p.id}`} className="font-mono text-xs font-semibold text-[#075B55]">
                      {p.receiptNo}
                    </Link>
                    <p className="truncate text-sm font-semibold text-[#202C2B]">{p.memberName}</p>
                    <p className="text-[11px] text-[#84918D]">{p.planName}</p>
                  </div>
                  <StatusBadge status={p.status} />
                </div>
                <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#FAFBF9] px-3 py-2 text-xs">
                  <div>
                    <p className="text-[10px] text-[#84918D]">Amount</p>
                    <p className="font-semibold tabular-nums text-[#202C2B]">{formatINR(p.amount)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-[#84918D]">Method &amp; Date</p>
                    <p className="font-medium text-[#202C2B]">{p.method} · {formatDate(p.date)}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Link href={`/payments/${p.id}`} className="flex-1">
                    <Button size="sm" variant="outline" className="w-full">
                      <Eye className="h-3.5 w-3.5" />
                      Details
                    </Button>
                  </Link>
                  <Button size="sm" variant="outline" onClick={() => onPreviewReceipt(p)}>
                    <Download className="h-3.5 w-3.5" />
                    Receipt
                  </Button>
                  {p.status !== "Refunded" && (
                    <Button size="icon" variant="outline" onClick={() => onInitiateRefund(p)} title="Record Refund">
                      <RotateCcw className="h-3.5 w-3.5 text-[#D96C6C]" />
                    </Button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#E4EAE5] bg-[#EEF2EA] text-[11px] font-semibold uppercase tracking-wider text-[#84918D]">
                <th className="px-4 py-3 whitespace-nowrap">
                  <TxnSortHeader label="Transaction ID" col="receiptNo" sortCol={sortCol} onSort={toggleSort} />
                </th>
                <th className="px-3 py-3 whitespace-nowrap">
                  <TxnSortHeader label="Member Name" col="memberName" sortCol={sortCol} onSort={toggleSort} />
                </th>
                <th className="px-3 py-3 whitespace-nowrap">Membership / Plan</th>
                <th className="px-3 py-3 whitespace-nowrap">
                  <TxnSortHeader label="Amount" col="amount" sortCol={sortCol} onSort={toggleSort} />
                </th>
                <th className="px-3 py-3 whitespace-nowrap">Method</th>
                <th className="px-3 py-3 whitespace-nowrap">
                  <TxnSortHeader label="Date" col="date" sortCol={sortCol} onSort={toggleSort} />
                </th>
                <th className="px-3 py-3 whitespace-nowrap">
                  <TxnSortHeader label="Status" col="status" sortCol={sortCol} onSort={toggleSort} />
                </th>
                <th className="px-4 py-3 text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-[#EEF2EA]">
              {paginated.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-xs text-[#84918D]">
                    No transactions match the selected filters.
                  </td>
                </tr>
              ) : (
                paginated.map((p) => (
                  <tr key={p.id} className="transition-colors hover:bg-[#EEF2EA]">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-[#202C2B] whitespace-nowrap">
                      <Link href={`/payments/${p.id}`} className="hover:text-[#075B55]">
                        {p.receiptNo}
                      </Link>
                      <p className="text-[10px] font-normal text-[#A3ADA8]">{p.referenceId}</p>
                    </td>
                    <td className="px-3 py-3 text-xs font-medium text-[#202C2B] whitespace-nowrap">
                      <Link href={`/members/${p.memberId}`} className="hover:text-[#075B55]">
                        {p.memberName}
                      </Link>
                    </td>
                    <td className="px-3 py-3 text-xs text-[#84918D] whitespace-nowrap">{p.planName}</td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <p className="text-xs font-semibold text-[#202C2B] tabular-nums">{formatINR(p.amount)}</p>
                      <p className="text-[10px] text-[#84918D] tabular-nums">GST: {formatINR(p.gstAmount)}</p>
                    </td>
                    <td className="px-3 py-3 text-xs text-[#202C2B] whitespace-nowrap">{p.method}</td>
                    <td className="px-3 py-3 font-mono text-xs text-[#84918D] whitespace-nowrap">
                      {formatDate(p.date)}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <StatusBadge status={p.status} />
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <Link href={`/payments/${p.id}`}>
                          <Button size="icon" variant="ghost" title="View Transaction Details">
                            <Eye className="h-3.5 w-3.5" />
                          </Button>
                        </Link>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button size="icon" variant="ghost">
                              <MoreHorizontal className="h-3.5 w-3.5" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent className="w-48">
                            <DropdownMenuItem asChild>
                              <Link href={`/payments/${p.id}`}>
                                <Eye className="h-3.5 w-3.5" />
                                View Details
                              </Link>
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => onPreviewReceipt(p)}>
                              <Download className="h-3.5 w-3.5" />
                              Download Receipt (Sim)
                            </DropdownMenuItem>
                            <DropdownMenuItem asChild>
                              <Link href={`/members/${p.memberId}`}>
                                <User className="h-3.5 w-3.5" />
                                View Member Profile
                              </Link>
                            </DropdownMenuItem>
                            {p.status !== "Refunded" && (
                              <>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                  onClick={() => onInitiateRefund(p)}
                                  className="text-[#D96C6C] focus:bg-[#F9EBEB] focus:text-[#D96C6C]"
                                >
                                  <RotateCcw className="h-3.5 w-3.5" />
                                  Record Refund (Sim)
                                </DropdownMenuItem>
                              </>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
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
    </div>
  );
}
