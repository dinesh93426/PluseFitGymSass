"use client";

import React, { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  CreditCard,
  FileText,
  Printer,
  RotateCcw,
  User,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { StatusBadge } from "@/components/shared/status-badge";
import { ReceiptPreviewDialog } from "@/components/payments/receipt-preview-dialog";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { Invoice } from "@/types/gym";
import { formatDate, formatINR } from "@/lib/format";
import { toast } from "sonner";

export default function PaymentDetailsPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <div className="h-28 animate-pulse rounded-xl border border-[#E4EAE5] bg-white" />
          <div className="h-64 animate-pulse rounded-xl border border-[#E4EAE5] bg-white" />
        </div>
      }
    >
      <PaymentDetailsContent />
    </Suspense>
  );
}

function PaymentDetailsContent() {
  const params = useParams<{ id: string }>();
  const { activeGym, getBranchName } = useTenantContext();

  const payments = useGymStore((s) => s.payments);
  const members = useGymStore((s) => s.members);
  const invoices = useGymStore((s) => s.invoices);
  const refunds = useGymStore((s) => s.refunds);
  const initiateSimulatedRefund = useGymStore((s) => s.initiateSimulatedRefund);

  const txn = useMemo(
    () => payments.find((p) => p.id === params.id) ?? null,
    [payments, params.id]
  );

  const [receiptOpen, setReceiptOpen] = useState(false);
  const [refundOpen, setRefundOpen] = useState(false);
  const [refundAmt, setRefundAmt] = useState(txn?.amount ?? 0);
  const [refundReason, setRefundReason] = useState("Billing adjustment / member request");

  if (!txn) {
    return (
      <Card className="p-12 text-center space-y-3">
        <p className="text-base font-semibold text-[#202C2B]">Transaction not found</p>
        <Link href="/payments">
          <Button>Back to Payments</Button>
        </Link>
      </Card>
    );
  }

  const member = members.find((m) => m.id === txn.memberId);
  const linkedInvoice = invoices.find((i) => i.memberId === txn.memberId && i.total === txn.amount);
  const txnRefunds = refunds.filter((r) => r.transactionId === txn.id);

  const subtotal = txn.subtotal ?? Math.round(txn.amount / 1.18);
  const cgst = Math.round(txn.gstAmount / 2);
  const sgst = txn.gstAmount - cgst;
  const paid = txn.amountPaid ?? (txn.status === "Paid" ? txn.amount : 0);

  const syntheticInvoice: Invoice = linkedInvoice ?? {
    id: txn.id,
    invoiceNo: txn.receiptNo,
    gymId: txn.gymId,
    branchId: txn.branchId,
    memberId: txn.memberId,
    memberName: txn.memberName,
    memberPhone: member?.phone ?? "+91 98450 00000",
    planName: txn.planName,
    subtotal,
    discount: txn.discountAmount ?? 0,
    cgst,
    sgst,
    total: txn.amount,
    amountPaid: paid,
    balanceDue: Math.max(0, txn.amount - paid),
    paymentMethod: txn.method,
    issueDate: txn.date,
    dueDate: txn.dueDate ?? txn.date,
    status: txn.status === "Refunded" ? "Paid" : txn.status,
    gstin: activeGym?.gstin ?? "29AABCI4821M1Z5",
  };

  return (
    <div className="space-y-6">
      <Link
        href="/payments"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#84918D] hover:text-[#202C2B]"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Payments &amp; Billing
      </Link>

      {/* Header */}
      <div className="flex flex-col gap-4 rounded-xl border border-[#E4EAE5] bg-white p-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-bold font-mono text-[#202C2B]">{txn.receiptNo}</h1>
            <StatusBadge status={txn.status} />
          </div>
          <p className="text-xs text-[#84918D]">
            Ref: <span className="font-mono">{txn.referenceId}</span> · {formatDate(txn.date)} ·{" "}
            {getBranchName(txn.branchId)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/members/${txn.memberId}`}>
            <Button variant="outline" size="sm">
              <User className="h-3.5 w-3.5" />
              View Member Profile
            </Button>
          </Link>
          <Button variant="outline" size="sm" onClick={() => setReceiptOpen(true)}>
            <Printer className="h-3.5 w-3.5" />
            Print Receipt
          </Button>
          {txn.status !== "Refunded" && (
            <Button
              variant="destructive"
              size="sm"
              onClick={() => {
                setRefundAmt(txn.amount);
                setRefundOpen(true);
              }}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Simulate Refund
            </Button>
          )}
        </div>
      </div>

      {/* Main Details Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CreditCard className="h-4 w-4 text-[#075B55]" />
              Payment Breakdown
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            <div className="flex justify-between">
              <span className="text-[#84918D]">Plan / Service</span>
              <span className="font-semibold text-[#202C2B]">{txn.planName}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#84918D]">Payment Method</span>
              <span className="font-semibold">{txn.method}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#84918D]">Taxable Subtotal</span>
              <span className="font-mono tabular-nums">{formatINR(subtotal)}</span>
            </div>
            {(txn.discountAmount ?? 0) > 0 && (
              <div className="flex justify-between text-[#27845C]">
                <span>Discount</span>
                <span className="font-mono tabular-nums">-{formatINR(txn.discountAmount ?? 0)}</span>
              </div>
            )}
            <div className="flex justify-between text-[#84918D]">
              <span>CGST (9%) + SGST (9%)</span>
              <span className="font-mono tabular-nums">{formatINR(cgst)} + {formatINR(sgst)}</span>
            </div>
            <div className="border-t border-[#E4EAE5] pt-2 flex justify-between text-sm font-bold">
              <span>Total Amount</span>
              <span className="text-[#075B55] tabular-nums">{formatINR(txn.amount)}</span>
            </div>
            {txn.notes && (
              <p className="rounded-lg bg-[#EEF2EA] p-2.5 text-[#84918D] border border-[#E4EAE5]">
                Notes: {txn.notes}
              </p>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <User className="h-4 w-4 text-[#202C2B]" />
              Member &amp; Linked Membership
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            <div className="flex justify-between">
              <span className="text-[#84918D]">Member Name</span>
              <Link href={`/members/${txn.memberId}`} className="font-semibold text-[#075B55] hover:underline">
                {txn.memberName} ({member?.memberCode ?? "MEM"})
              </Link>
            </div>
            <div className="flex justify-between">
              <span className="text-[#84918D]">Phone</span>
              <span className="font-mono">{member?.phone ?? "—"}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#84918D]">Current Membership Plan</span>
              <span className="font-semibold">{member?.currentPlanName ?? txn.planName}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#84918D]">Membership Expiry</span>
              <span className="font-mono">{member ? formatDate(member.planEndDate) : "—"}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#84918D]">Linked Invoice No.</span>
              <span className="font-mono font-semibold">{syntheticInvoice.invoiceNo}</span>
            </div>
            <div className="pt-2">
              <Button size="sm" variant="outline" onClick={() => setReceiptOpen(true)}>
                <FileText className="h-3.5 w-3.5" />
                View Full GST Invoice
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Refund History & Transaction Timeline */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Refund History ({txnRefunds.length})</CardTitle>
            <CardDescription>Simulated reversals linked to this transaction</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {txnRefunds.length === 0 ? (
              <p className="text-[#84918D]">No refunds initiated for this transaction.</p>
            ) : (
              txnRefunds.map((r) => (
                <div key={r.id} className="rounded-lg border border-[#E4EAE5] p-3 space-y-1">
                  <div className="flex justify-between font-semibold">
                    <span>Refund: {formatINR(r.refundAmount)}</span>
                    <StatusBadge status={r.status} />
                  </div>
                  <p className="text-[#84918D]">{formatDate(r.refundDate)} · {r.reason}</p>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Transaction Timeline</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="h-4 w-4 text-[#27845C] shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-[#202C2B]">Transaction Created ({txn.receiptNo})</p>
                <p className="text-[#84918D]">{formatDate(txn.date)} via {txn.method} · Ref {txn.referenceId}</p>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <FileText className="h-4 w-4 text-[#075B55] shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-[#202C2B]">GST Invoice Generated ({syntheticInvoice.invoiceNo})</p>
                <p className="text-[#84918D]">CGST {formatINR(cgst)} + SGST {formatINR(sgst)} calculated</p>
              </div>
            </div>
            {txnRefunds.map((r) => (
              <div key={r.id} className="flex items-start gap-2.5">
                <RotateCcw className="h-4 w-4 text-[#D96C6C] shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-[#202C2B]">Simulated Refund Recorded</p>
                  <p className="text-[#84918D]">{formatDate(r.refundDate)} · {formatINR(r.refundAmount)}</p>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <ReceiptPreviewDialog
        open={receiptOpen}
        onOpenChange={setReceiptOpen}
        invoice={syntheticInvoice}
        gym={activeGym}
        branchName={getBranchName(txn.branchId)}
      />

      <Dialog open={refundOpen} onOpenChange={setRefundOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Simulate Refund — {txn.receiptNo}</DialogTitle>
            <DialogDescription>
              Frontend simulation only. Marks transaction as Refunded in local state.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="space-y-1">
              <Label>Refund Amount (₹)</Label>
              <Input
                type="number"
                min={1}
                max={txn.amount}
                value={refundAmt}
                onChange={(e) => setRefundAmt(Number(e.target.value))}
              />
            </div>
            <div className="space-y-1">
              <Label>Reason</Label>
              <Textarea value={refundReason} onChange={(e) => setRefundReason(e.target.value)} rows={2} />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setRefundOpen(false)}>Cancel</Button>
              <Button
                variant="destructive"
                onClick={() => {
                  const res = initiateSimulatedRefund(txn.id, refundAmt, refundReason);
                  if (!res.ok) {
                    toast.error(res.message);
                    return;
                  }
                  toast.success(res.message);
                  setRefundOpen(false);
                }}
              >
                Confirm Simulated Refund
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
