"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  MessageSquare,
  Phone,
  Smartphone,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SelectField } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { StatusBadge } from "@/components/shared/status-badge";
import { useGymStore } from "@/store/useGymStore";
import { Member, PaymentTransaction } from "@/types/gym";
import { formatDate, formatINR } from "@/lib/format";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

const TODAY = new Date("2026-12-11");

function getDaysOverdue(dueDateIso: string): number {
  const d = new Date(dueDateIso);
  if (Number.isNaN(d.getTime())) return 0;
  return Math.floor((TODAY.getTime() - d.getTime()) / (1000 * 60 * 60 * 24));
}

export function PendingDuesView({
  payments,
  members,
}: {
  payments: PaymentTransaction[];
  members: Member[];
}) {
  const collectPendingDue = useGymStore((s) => s.collectPendingDue);
  const sendQuickWhatsApp = useGymStore((s) => s.sendQuickWhatsApp);

  const [filterMode, setFilterMode] = useState<"all" | "overdue" | "upcoming">("all");
  const [sortBy, setSortBy] = useState<"dueDate" | "balance">("dueDate");
  const [collectTarget, setCollectTarget] = useState<PaymentTransaction | null>(null);
  const [collectMode, setCollectMode] = useState<"full" | "partial">("full");
  const [payAmount, setPayAmount] = useState(0);
  const [payMethod, setPayMethod] = useState<PaymentTransaction["method"]>("UPI");

  const memberMap = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);

  const duesList = useMemo(() => {
    const raw = payments.filter(
      (p) => p.status === "Pending" || p.status === "Overdue" || p.status === "Partially Paid"
    );
    const filtered = raw.filter((p) => {
      const overdueDays = getDaysOverdue(p.dueDate ?? p.date);
      if (filterMode === "overdue") return p.status === "Overdue" || overdueDays > 0;
      if (filterMode === "upcoming") return p.status !== "Overdue" && overdueDays <= 0;
      return true;
    });
    return filtered.sort((a, b) => {
      if (sortBy === "balance") {
        const ba = a.amount - (a.amountPaid ?? 0);
        const bb = b.amount - (b.amountPaid ?? 0);
        return bb - ba;
      }
      return (a.dueDate ?? a.date).localeCompare(b.dueDate ?? b.date);
    });
  }, [payments, filterMode, sortBy]);

  const openCollect = (p: PaymentTransaction, mode: "full" | "partial") => {
    const rem = Math.max(0, p.amount - (p.amountPaid ?? 0));
    setCollectTarget(p);
    setCollectMode(mode);
    setPayAmount(mode === "full" ? rem : Math.max(500, Math.round(rem / 2)));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2">
          {(
            [
              { key: "all", label: "All Dues" },
              { key: "overdue", label: "Overdue Only" },
              { key: "upcoming", label: "Upcoming Dues" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilterMode(tab.key)}
              className={cn(
                "rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                filterMode === tab.key
                  ? "border-[#075B55] bg-[#E8F3EF] text-[#075B55]"
                  : "border-[#E4EAE5] bg-white text-[#84918D] hover:bg-[#EEF2EA]"
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <SelectField
          aria-label="Sort dues"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as "dueDate" | "balance")}
          options={[
            { label: "Sort by Due Date", value: "dueDate" },
            { label: "Sort by Balance (High → Low)", value: "balance" },
          ]}
          className="w-56"
        />
      </div>

      {duesList.length === 0 ? (
        <Card className="p-12 text-center text-xs text-[#84918D]">
          No pending or overdue dues in this filter.
        </Card>
      ) : (
        <div className="space-y-3">
          {duesList.map((p) => {
            const mem = memberMap.get(p.memberId);
            const paid = p.amountPaid ?? 0;
            const remaining = Math.max(0, p.amount - paid);
            const dueDate = p.dueDate ?? p.date;
            const overdueDays = getDaysOverdue(dueDate);
            const isOverdue = p.status === "Overdue" || overdueDays > 0;

            return (
              <Card
                key={p.id}
                className={cn(
                  "p-4 border-l-4",
                  isOverdue ? "border-l-[#D96C6C]" : "border-l-[#D4A72C]"
                )}
              >
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link href={`/members/${p.memberId}`} className="text-sm font-semibold text-[#202C2B] hover:text-[#075B55]">
                        {p.memberName}
                      </Link>
                      <span className="inline-flex items-center gap-1 font-mono text-xs text-[#84918D]">
                        <Phone className="h-3 w-3" />
                        {mem?.phone ?? "+91 98450 00000"}
                      </span>
                      <StatusBadge status={p.status} />
                      {isOverdue ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#F9EBEB] px-2 py-0.5 text-[10px] font-semibold text-[#D96C6C]">
                          <AlertTriangle className="h-3 w-3" />
                          {Math.max(1, overdueDays)}d overdue
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#FAF3D4] px-2 py-0.5 text-[10px] font-semibold text-[#B45309]">
                          <Clock className="h-3 w-3" />
                          Due {formatDate(dueDate)}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#84918D]">
                      <span>Plan: <strong>{p.planName}</strong></span>
                      <span>Total: <strong className="tabular-nums">{formatINR(p.amount)}</strong></span>
                      <span>Paid: <strong className="text-[#27845C] tabular-nums">{formatINR(paid)}</strong></span>
                      <span>
                        Balance: <strong className="text-[#D96C6C] tabular-nums">{formatINR(remaining)}</strong>
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        sendQuickWhatsApp(
                          p.memberName,
                          mem?.phone ?? "+91 98450 00000",
                          `Hi ${p.memberName}, reminder for pending balance of ${formatINR(remaining)} (${p.planName}).`,
                          "Payment Due Reminder"
                        );
                        toast.success(`Simulated WhatsApp reminder sent to ${p.memberName}`);
                      }}
                    >
                      <MessageSquare className="h-3.5 w-3.5 text-[#27845C]" />
                      WhatsApp
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => toast.success(`Simulated SMS payment alert sent to ${p.memberName}`)}
                    >
                      <Smartphone className="h-3.5 w-3.5 text-[#6D9FC4]" />
                      SMS
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => openCollect(p, "partial")}>
                      Partial Pay
                    </Button>
                    <Button size="sm" onClick={() => openCollect(p, "full")}>
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Full Pay
                    </Button>
                    <Link href={`/payments/${p.id}`}>
                      <Button size="sm" variant="ghost">History</Button>
                    </Link>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Collect Payment Modal */}
      <Dialog open={!!collectTarget} onOpenChange={(o) => !o && setCollectTarget(null)}>
        <DialogContent className="max-w-sm">
          {collectTarget && (
            <>
              <DialogHeader>
                <DialogTitle>
                  {collectMode === "full" ? "Record Full Settlement" : "Record Partial Payment"}
                </DialogTitle>
                <DialogDescription>
                  {collectTarget.memberName} · Remaining balance{" "}
                  {formatINR(Math.max(0, collectTarget.amount - (collectTarget.amountPaid ?? 0)))}
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3 text-xs">
                <div className="space-y-1">
                  <Label>Amount Collecting Now (₹)</Label>
                  <Input
                    type="number"
                    min={100}
                    max={Math.max(0, collectTarget.amount - (collectTarget.amountPaid ?? 0))}
                    value={payAmount}
                    onChange={(e) => setPayAmount(Number(e.target.value))}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Payment Method</Label>
                  <SelectField
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value as PaymentTransaction["method"])}
                    options={["UPI", "Cash", "Credit/Debit Card", "Bank Transfer", "Razorpay"].map((m) => ({
                      label: m,
                      value: m,
                    }))}
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Button variant="outline" onClick={() => setCollectTarget(null)}>Cancel</Button>
                  <Button
                    onClick={() => {
                      collectPendingDue(
                        collectTarget.id,
                        payAmount,
                        payMethod,
                        `${collectMode === "full" ? "Full" : "Partial"} due settlement`
                      );
                      toast.success(`Collected ${formatINR(payAmount)} from ${collectTarget.memberName}`);
                      setCollectTarget(null);
                    }}
                  >
                    Confirm Payment
                  </Button>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
