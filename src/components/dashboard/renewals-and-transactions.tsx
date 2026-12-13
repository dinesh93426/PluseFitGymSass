"use client";

import React from "react";
import Link from "next/link";
import { ArrowUpRight, MessageSquare, RefreshCw } from "lucide-react";
import { DataTable, ColumnDef } from "@/components/shared/data-table";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Member, MembershipPlan, PaymentTransaction } from "@/types/gym";
import { formatDate, formatINR, getInitials } from "@/lib/format";
import { toast } from "sonner";

export function RenewalsTableCard({
  members,
  plans,
  onRemind,
}: {
  members: Member[];
  plans: MembershipPlan[];
  onRemind: (member: Member) => void;
}) {
  const planPriceMap = new Map(plans.map((p) => [p.id, p.priceInr]));

  const columns: ColumnDef<Member>[] = [
    {
      key: "member",
      header: "Member",
      sortable: true,
      sortValue: (m) => m.fullName,
      render: (m) => (
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#E8F3EF] text-[11px] font-semibold text-[#075B55]">
            {getInitials(m.fullName)}
          </div>
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-[#202C2B]">{m.fullName}</p>
            <p className="font-mono text-[10px] text-[#84918D]">{m.memberCode}</p>
          </div>
        </div>
      ),
    },
    {
      key: "plan",
      header: "Plan",
      sortable: true,
      sortValue: (m) => m.currentPlanName,
      render: (m) => <span className="text-xs text-[#202C2B]">{m.currentPlanName}</span>,
    },
    {
      key: "expiry",
      header: "Expiry Date",
      sortable: true,
      sortValue: (m) => m.planEndDate,
      render: (m) => <span className="font-mono text-xs text-[#84918D]">{formatDate(m.planEndDate)}</span>,
    },
    {
      key: "amount",
      header: "Amount",
      sortable: true,
      sortValue: (m) => planPriceMap.get(m.currentPlanId) ?? 2999,
      render: (m) => (
        <span className="text-xs font-semibold text-[#202C2B] tabular-nums">
          {formatINR(planPriceMap.get(m.currentPlanId) ?? 2999)}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      sortable: true,
      sortValue: (m) => m.status,
      render: (m) => <StatusBadge status={m.status} />,
    },
    {
      key: "action",
      header: "Action",
      className: "text-right",
      render: (m) => (
        <div className="flex items-center justify-end gap-1.5">
          <Button
            size="sm"
            variant="outline"
            onClick={() => onRemind(m)}
            title="Send WhatsApp Reminder"
          >
            <MessageSquare className="h-3.5 w-3.5 text-[#27845C]" />
            Remind
          </Button>
          <Link href="/memberships">
            <Button size="sm" variant="ghost" title="Renew in Memberships">
              <RefreshCw className="h-3.5 w-3.5 text-[#075B55]" />
            </Button>
          </Link>
        </div>
      ),
    },
  ];

  return (
    <Card className="overflow-hidden">
      <CardHeader className="flex flex-row items-center justify-between border-b border-[#E4EAE5] pb-3">
        <div>
          <CardTitle>Upcoming &amp; Overdue Renewals</CardTitle>
          <CardDescription>Search, sort, and send instant WhatsApp UPI renewal links</CardDescription>
        </div>
        <Link
          href="/memberships"
          className="inline-flex items-center gap-0.5 text-xs font-medium text-[#075B55] hover:underline"
        >
          Manage all <ArrowUpRight className="h-3.5 w-3.5" />
        </Link>
      </CardHeader>
      <div className="[&>div]:border-0 [&>div]:shadow-none [&>div]:rounded-none">
        <DataTable
          data={members}
          columns={columns}
          pageSize={5}
          searchPlaceholder="Search renewing member or plan..."
          searchPredicate={(m, q) =>
            m.fullName.toLowerCase().includes(q) ||
            m.memberCode.toLowerCase().includes(q) ||
            m.currentPlanName.toLowerCase().includes(q)
          }
          emptyMessage="No upcoming or overdue renewals match your filter."
        />
      </div>
    </Card>
  );
}

export function RecentTransactionsTableCard({ payments }: { payments: PaymentTransaction[] }) {
  const columns: ColumnDef<PaymentTransaction>[] = [
    {
      key: "member",
      header: "Member",
      sortable: true,
      sortValue: (p) => p.memberName,
      render: (p) => (
        <div>
          <p className="text-xs font-semibold text-[#202C2B]">{p.memberName}</p>
          <p className="text-[11px] text-[#84918D] truncate max-w-[140px]">{p.planName}</p>
        </div>
      ),
    },
    {
      key: "txn",
      header: "Transaction ID",
      sortable: true,
      sortValue: (p) => p.receiptNo,
      render: (p) => (
        <div>
          <p className="font-mono text-xs font-medium text-[#202C2B]">{p.receiptNo}</p>
          <p className="font-mono text-[10px] text-[#A3ADA8] truncate max-w-[120px]">{p.referenceId}</p>
        </div>
      ),
    },
    {
      key: "method",
      header: "Method",
      sortable: true,
      sortValue: (p) => p.method,
      render: (p) => <span className="text-xs text-[#202C2B]">{p.method}</span>,
    },
    {
      key: "amount",
      header: "Amount",
      sortable: true,
      sortValue: (p) => p.amount,
      render: (p) => <span className="text-xs font-semibold text-[#202C2B] tabular-nums">{formatINR(p.amount)}</span>,
    },
    {
      key: "date",
      header: "Date",
      sortable: true,
      sortValue: (p) => p.date,
      render: (p) => <span className="text-xs text-[#84918D]">{formatDate(p.date)}</span>,
    },
    {
      key: "status",
      header: "Status",
      sortable: true,
      sortValue: (p) => p.status,
      render: (p) => <StatusBadge status={p.status} />,
    },
  ];

  return (
    <Card className="overflow-hidden">
      <CardHeader className="flex flex-row items-center justify-between border-b border-[#E4EAE5] pb-3">
        <div>
          <CardTitle>Recent Transactions</CardTitle>
          <CardDescription>Live UPI, Razorpay, card &amp; desk settlements</CardDescription>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => toast.success("Exported recent transactions CSV")}
            className="text-xs font-medium text-[#84918D] hover:text-[#202C2B] cursor-pointer"
          >
            Export
          </button>
          <Link
            href="/payments"
            className="inline-flex items-center gap-0.5 text-xs font-medium text-[#075B55] hover:underline"
          >
            Ledger <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </CardHeader>
      <div className="[&>div]:border-0 [&>div]:shadow-none [&>div]:rounded-none">
        <DataTable
          data={payments}
          columns={columns}
          pageSize={5}
          searchPlaceholder="Search member, receipt, or UPI ref..."
          searchPredicate={(p, q) =>
            p.memberName.toLowerCase().includes(q) ||
            p.receiptNo.toLowerCase().includes(q) ||
            p.referenceId.toLowerCase().includes(q) ||
            p.method.toLowerCase().includes(q)
          }
          emptyMessage="No transactions match your search."
        />
      </div>
    </Card>
  );
}
