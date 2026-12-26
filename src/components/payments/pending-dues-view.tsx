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
import { useAuthStore } from "@/store/useAuthStore";
import { useGymStore } from "@/store/useGymStore";
import { paymentsService } from "@/services/payments.service";
import { Invoice, Member, PaymentTransaction } from "@/types/gym";
import { formatDate, formatINR } from "@/lib/format";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

interface DueItem {
  key: string;
  kind: "invoice" | "payment";
  invoiceId?: string;
  paymentId?: string;
  memberId: string;
  branchId: string;
  memberName: string;
  planName: string;
  referenceLabel?: string;
  totalAmount: number;
  paidAmount: number;
  remaining: number;
  dueDate: string;
  status: string;
}

const METHOD_MAP: Record<PaymentTransaction["method"], string> = {
  UPI: "UPI",
  Cash: "CASH",
  "Credit/Debit Card": "CARD",
  "Bank Transfer": "BANK_TRANSFER",
  Razorpay: "RAZORPAY",
};

function getDaysOverdue(dueDateIso: string): number {
  const d = new Date(dueDateIso);
  if (Number.isNaN(d.getTime())) return 0;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  d.setHours(0, 0, 0, 0);
  return Math.floor((today.getTime() - d.getTime()) / (1000 * 60 * 60 * 24));
}

export function PendingDuesView({
  payments,
  invoices = [],
  members,
  onSettled,
}: {
  payments: PaymentTransaction[];
  invoices?: Invoice[];
  members: Member[];
  onSettled?: () => void;
}) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const hydrateFromBackend = useGymStore((s) => s.hydrateFromBackend);
  const collectPendingDue = useGymStore((s) => s.collectPendingDue);
  const sendQuickWhatsApp = useGymStore((s) => s.sendQuickWhatsApp);

  const [filterMode, setFilterMode] = useState<"all" | "overdue" | "upcoming">("all");
  const [sortBy, setSortBy] = useState<"dueDate" | "balance">("dueDate");
  const [collectTarget, setCollectTarget] = useState<DueItem | null>(null);
  const [collectMode, setCollectMode] = useState<"full" | "partial">("full");
  const [payAmount, setPayAmount] = useState(0);
  const [payMethod, setPayMethod] = useState<PaymentTransaction["method"]>("UPI");
  const [isSaving, setIsSaving] = useState(false);

  const memberMap = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);

  const duesList = useMemo(() => {
    const openInvoices = invoices.filter((inv) => {
      if (inv.status === "Paid") return false;
      const bal = inv.balanceDue ?? Math.max(0, inv.total - (inv.amountPaid ?? 0));
      return bal > 0;
    });
    const openInvoiceMemberIds = new Set(openInvoices.map((inv) => inv.memberId));

    const invoiceItems: DueItem[] = openInvoices.map((inv) => {
      const paidAmount = inv.amountPaid ?? Math.max(0, inv.total - (inv.balanceDue ?? 0));
      const remaining = inv.balanceDue ?? Math.max(0, inv.total - paidAmount);
      return {
        key: `inv-${inv.id}`,
        kind: "invoice",
        invoiceId: inv.id,
        memberId: inv.memberId,
        branchId: inv.branchId,
        memberName: inv.memberName,
        planName: inv.planName,
        referenceLabel: inv.invoiceNo,
        totalAmount: inv.total,
        paidAmount,
        remaining,
        dueDate: inv.dueDate || inv.issueDate,
        status: inv.status,
      };
    });

    const paymentItems: DueItem[] = payments
      .filter(
        (p) =>
          (p.status === "Pending" || p.status === "Overdue" || p.status === "Partially Paid") &&
          !openInvoiceMemberIds.has(p.memberId)
      )
      .map((p) => {
        const paidAmount = p.amountPaid ?? 0;
        const remaining = Math.max(0, p.amount - paidAmount);
        return {
          key: `pay-${p.id}`,
          kind: "payment",
          paymentId: p.id,
          memberId: p.memberId,
          branchId: p.branchId,
          memberName: p.memberName,
          planName: p.planName,
          referenceLabel: p.receiptNo,
          totalAmount: p.amount,
          paidAmount,
          remaining,
          dueDate: p.dueDate ?? p.date,
          status: p.status,
        };
      });

    const combined = [...invoiceItems, ...paymentItems];
    const filtered = combined.filter((item) => {
      const overdueDays = getDaysOverdue(item.dueDate);
      if (filterMode === "overdue") return item.status === "Overdue" || overdueDays > 0;
      if (filterMode === "upcoming") return item.status !== "Overdue" && overdueDays <= 0;
      return true;
    });
    return filtered.sort((a, b) => {
      if (sortBy === "balance") {
        return b.remaining - a.remaining;
      }
      return a.dueDate.localeCompare(b.dueDate);
    });
  }, [invoices, payments, filterMode, sortBy]);

  const openCollect = (item: DueItem, mode: "full" | "partial") => {
    setCollectTarget(item);
    setCollectMode(mode);
    setPayAmount(mode === "full" ? item.remaining : Math.max(1, Math.round(item.remaining / 2)));
  };

  const handleConfirmSettlement = async () => {
    if (!collectTarget) return;
    if (payAmount <= 0 || payAmount > collectTarget.remaining) {
      toast.error(`Enter a valid amount between ₹1 and ${formatINR(collectTarget.remaining)}.`);
      return;
    }

    if (isAuthenticated) {
      setIsSaving(true);
      try {
        await paymentsService.createPayment({
          memberId: collectTarget.memberId,
          branchId: collectTarget.branchId,
          ...(collectTarget.invoiceId ? { invoiceId: collectTarget.invoiceId } : {}),
          amountInr: payAmount,
          method: METHOD_MAP[payMethod],
          status: payMethod === "Razorpay" ? "PENDING" : "SUCCESS",
          paidAt: new Date().toISOString(),
          referenceId: `${METHOD_MAP[payMethod]}-${Date.now()}`,
          notes: `${collectMode === "full" ? "Full" : "Partial"} due settlement`,
          idempotencyKey: `due-settle-${crypto.randomUUID()}`,
        });
        await hydrateFromBackend();
        onSettled?.();
        toast.success(`Collected ${formatINR(payAmount)} from ${collectTarget.memberName}`);
        setCollectTarget(null);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Could not record due settlement.");
      } finally {
        setIsSaving(false);
      }
      return;
    }

    if (collectTarget.paymentId) {
      collectPendingDue(
        collectTarget.paymentId,
        payAmount,
        payMethod,
        `${collectMode === "full" ? "Full" : "Partial"} due settlement`
      );
      toast.success(`Collected ${formatINR(payAmount)} from ${collectTarget.memberName}`);
      setCollectTarget(null);
    }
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
          {duesList.map((d) => {
            const mem = memberMap.get(d.memberId);
            const phone = mem?.phone ?? "";
            const overdueDays = getDaysOverdue(d.dueDate);
            const isOverdue = d.status === "Overdue" || overdueDays > 0;
            const reminderText = `Hi ${d.memberName}, friendly reminder for your pending gym balance of ${formatINR(d.remaining)} (${d.planName}${d.referenceLabel ? ` · ${d.referenceLabel}` : ""}). Please complete payment at your earliest convenience.`;

            return (
              <Card
                key={d.key}
                className={cn(
                  "p-4 border-l-4",
                  isOverdue ? "border-l-[#D96C6C]" : "border-l-[#D4A72C]"
                )}
              >
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link href={`/members/${d.memberId}`} className="text-sm font-semibold text-[#202C2B] hover:text-[#075B55]">
                        {d.memberName}
                      </Link>
                      {phone && (
                        <span className="inline-flex items-center gap-1 font-mono text-xs text-[#84918D]">
                          <Phone className="h-3 w-3" />
                          {phone}
                        </span>
                      )}
                      {d.referenceLabel && (
                        <span className="font-mono text-[11px] text-[#84918D]">{d.referenceLabel}</span>
                      )}
                      <StatusBadge status={d.status} />
                      {isOverdue ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#F9EBEB] px-2 py-0.5 text-[10px] font-semibold text-[#D96C6C]">
                          <AlertTriangle className="h-3 w-3" />
                          {Math.max(1, overdueDays)}d overdue
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#FAF3D4] px-2 py-0.5 text-[10px] font-semibold text-[#B45309]">
                          <Clock className="h-3 w-3" />
                          Due {formatDate(d.dueDate)}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#84918D]">
                      <span>Plan: <strong>{d.planName}</strong></span>
                      <span>Total: <strong className="tabular-nums">{formatINR(d.totalAmount)}</strong></span>
                      <span>Paid: <strong className="text-[#27845C] tabular-nums">{formatINR(d.paidAmount)}</strong></span>
                      <span>
                        Balance: <strong className="text-[#D96C6C] tabular-nums">{formatINR(d.remaining)}</strong>
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        const digits = phone.replace(/\D/g, "");
                        sendQuickWhatsApp(d.memberName, phone, reminderText, "Payment Due Reminder");
                        if (digits.length >= 10) {
                          const waPhone = digits.length === 10 ? `91${digits}` : digits;
                          window.open(
                            `https://wa.me/${waPhone}?text=${encodeURIComponent(reminderText)}`,
                            "_blank",
                            "noopener,noreferrer"
                          );
                        } else {
                          toast.info(`Reminder logged for ${d.memberName} (no valid WhatsApp phone number).`);
                        }
                      }}
                    >
                      <MessageSquare className="h-3.5 w-3.5 text-[#27845C]" />
                      WhatsApp
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        if (phone) {
                          window.location.href = `sms:${phone}?body=${encodeURIComponent(reminderText)}`;
                        } else {
                          toast.info("Member phone number is unavailable.");
                        }
                      }}
                    >
                      <Smartphone className="h-3.5 w-3.5 text-[#6D9FC4]" />
                      SMS
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => openCollect(d, "partial")}>
                      Partial Pay
                    </Button>
                    <Button size="sm" onClick={() => openCollect(d, "full")}>
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Full Pay
                    </Button>
                    <Link href={d.kind === "invoice" ? "/invoices" : `/payments/${d.paymentId}`}>
                      <Button size="sm" variant="ghost">{d.kind === "invoice" ? "Invoice" : "History"}</Button>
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
                  {collectTarget.memberName} · Remaining balance {formatINR(collectTarget.remaining)}
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3 text-xs">
                <div className="space-y-1">
                  <Label>Amount Collecting Now (₹)</Label>
                  <Input
                    type="number"
                    min={1}
                    max={collectTarget.remaining}
                    value={payAmount}
                    onChange={(e) => setPayAmount(Number(e.target.value))}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Payment Method</Label>
                  <SelectField
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value as PaymentTransaction["method"])}
                    options={["UPI", "Cash", "Credit/Debit Card", "Bank Transfer"].map((m) => ({
                      label: m,
                      value: m,
                    }))}
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Button variant="outline" disabled={isSaving} onClick={() => setCollectTarget(null)}>Cancel</Button>
                  <Button disabled={isSaving} onClick={() => void handleConfirmSettlement()}>
                    {isSaving ? "Saving..." : "Confirm Payment"}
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
