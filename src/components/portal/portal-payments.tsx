"use client";

import React, { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, CreditCard, Download, Eye, FileText, XCircle } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/shared/status-badge";
import { SelectField } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useGymStore } from "@/store/useGymStore";
import { Invoice, Member, PaymentTransaction } from "@/types/gym";
import { formatDate, formatINR } from "@/lib/format";
import { toast } from "sonner";

export function PortalPayments({ member }: { member: Member }) {
  const payments = useGymStore((s) => s.payments);
  const invoices = useGymStore((s) => s.invoices);
  const collectPendingDue = useGymStore((s) => s.collectPendingDue);
  const recordPaymentFull = useGymStore((s) => s.recordPaymentFull);

  const [selectedTx, setSelectedTx] = useState<PaymentTransaction | null>(null);
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [payMethod, setPayMethod] = useState<PaymentTransaction["method"]>("UPI");
  const [payResult, setPayResult] = useState<"idle" | "success" | "failed">("idle");

  const memberPayments = useMemo(
    () => payments.filter((p) => p.memberId === member.id),
    [payments, member.id]
  );
  const memberInvoices = useMemo(
    () => invoices.filter((i) => i.memberId === member.id),
    [invoices, member.id]
  );

  const pendingPayments = memberPayments.filter(
    (p) => p.status === "Pending" || p.status === "Overdue" || p.status === "Partially Paid"
  );
  const pendingBalance = Math.max(
    member.pendingDue,
    pendingPayments.reduce((s, p) => s + (p.amount - (p.amountPaid ?? 0)), 0)
  );

  const handleSimulatedPay = (simulateSuccess: boolean) => {
    if (!simulateSuccess) {
      setPayResult("failed");
      toast.error("Simulated payment declined (Demo Failure Scenario)");
      return;
    }

    if (pendingPayments.length > 0) {
      pendingPayments.forEach((p) => {
        const rem = Math.max(0, p.amount - (p.amountPaid ?? 0));
        if (rem > 0) {
          collectPendingDue(p.id, rem, payMethod, "Paid via Member Portal (Demo)");
        }
      });
    } else if (pendingBalance > 0) {
      recordPaymentFull({
        memberId: member.id,
        planName: member.currentPlanName,
        totalAmount: pendingBalance,
        discountAmount: 0,
        taxPct: 18,
        finalAmount: pendingBalance,
        method: payMethod,
        date: "2026-12-11",
        referenceId: `PORTAL-DEMO-${Date.now().toString().slice(-5)}`,
        notes: "Simulated portal payment",
      });
    }
    setPayResult("success");
    toast.success("Simulated payment completed! No real money was charged.");
  };

  const downloadReceiptSim = (ref: string, amount: number) => {
    const content = `PULSEFIT DEMO RECEIPT\nMember: ${member.fullName} (${member.memberCode})\nReference: ${ref}\nAmount: ${formatINR(amount)}\nNote: Frontend simulation receipt — not a tax receipt.`;
    const blob = new Blob([content], { type: "text/plain;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${ref}-receipt-demo.txt`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Downloaded simulated receipt ${ref}`);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2 rounded-lg border border-[#A8D5C8] bg-[#E8F3EF] px-4 py-2.5 text-xs text-[#075B55]">
        <AlertTriangle className="h-4 w-4 shrink-0 text-[#EA580C]" />
        <span>
          <strong>Payment Simulation Mode:</strong> No real UPI, Razorpay, or card transactions are processed in this prototype.
        </span>
      </div>

      {/* Outstanding Balance Card */}
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
          <div>
            <p className="text-xs font-medium text-[#84918D]">Outstanding Balance</p>
            <p className="mt-1 text-3xl font-bold text-[#202C2B] tabular-nums">{formatINR(pendingBalance)}</p>
            <p className="mt-0.5 text-xs text-[#84918D]">
              {pendingBalance > 0 ? "Due immediately to avoid access interruption" : "All membership invoices settled"}
            </p>
          </div>
          {pendingBalance > 0 ? (
            <Button
              onClick={() => {
                setPayResult("idle");
                setPayModalOpen(true);
              }}
            >
              <CreditCard className="h-4 w-4" />
              Pay Now (Demo)
            </Button>
          ) : (
            <Badge variant="success">No Dues Pending</Badge>
          )}
        </CardContent>
      </Card>

      {/* Payment History & Invoices */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Payment History &amp; Receipts</CardTitle>
            <CardDescription>Click a row for transaction breakdown or receipt</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            {memberPayments.length === 0 ? (
              <p className="py-6 text-center text-[#84918D]">No payment transactions recorded.</p>
            ) : (
              memberPayments.map((tx) => (
                <div key={tx.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E4EAE5] p-3">
                  <div>
                    <p className="font-semibold text-[#202C2B]">{tx.planName}</p>
                    <p className="font-mono text-[11px] text-[#84918D]">
                      {tx.receiptNo} · {tx.method} · {formatDate(tx.date)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold tabular-nums">{formatINR(tx.amount)}</span>
                    <StatusBadge status={tx.status} />
                    <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setSelectedTx(tx)}>
                      <Eye className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-7 w-7"
                      onClick={() => downloadReceiptSim(tx.receiptNo, tx.amount)}
                    >
                      <Download className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Membership Invoices (Demo GST)</CardTitle>
            <CardDescription>View GST invoice previews</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            {memberInvoices.length === 0 ? (
              <p className="py-6 text-center text-[#84918D]">No invoices issued yet.</p>
            ) : (
              memberInvoices.map((inv) => (
                <div key={inv.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E4EAE5] p-3">
                  <div>
                    <p className="font-mono font-semibold text-[#202C2B]">{inv.invoiceNo}</p>
                    <p className="text-[11px] text-[#84918D]">
                      {inv.planName} · Issued {formatDate(inv.issueDate)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold tabular-nums">{formatINR(inv.total)}</span>
                    <StatusBadge status={inv.status} />
                    <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => setSelectedInvoice(inv)}>
                      <FileText className="h-3 w-3" />
                      Invoice
                    </Button>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Simulated Pay Now Dialog */}
      <Dialog open={payModalOpen} onOpenChange={setPayModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Simulated Fee Checkout</DialogTitle>
            <DialogDescription>
              Amount Payable: <strong>{formatINR(pendingBalance)}</strong> (No real transaction occurs)
            </DialogDescription>
          </DialogHeader>

          {payResult === "idle" && (
            <div className="space-y-4 text-xs">
              <div className="space-y-1">
                <label className="font-medium text-[#202C2B]">Select Simulated Method</label>
                <SelectField
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value as PaymentTransaction["method"])}
                  options={["UPI", "Razorpay", "Credit/Debit Card", "Bank Transfer"].map((m) => ({ label: m, value: m }))}
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Button type="button" onClick={() => handleSimulatedPay(true)}>
                  <CheckCircle2 className="h-4 w-4" />
                  Simulate Success
                </Button>
                <Button type="button" variant="destructive" onClick={() => handleSimulatedPay(false)}>
                  <XCircle className="h-4 w-4" />
                  Simulate Failure
                </Button>
              </div>
            </div>
          )}

          {payResult === "success" && (
            <div className="space-y-3 text-center py-4">
              <CheckCircle2 className="mx-auto h-10 w-10 text-[#27845C]" />
              <p className="text-base font-bold text-[#202C2B]">Demo Payment Successful</p>
              <p className="text-xs text-[#84918D]">
                Your simulated dues have been settled locally in this prototype.
              </p>
              <Button onClick={() => setPayModalOpen(false)}>Done</Button>
            </div>
          )}

          {payResult === "failed" && (
            <div className="space-y-3 text-center py-4">
              <XCircle className="mx-auto h-10 w-10 text-[#D96C6C]" />
              <p className="text-base font-bold text-[#202C2B]">Demo Payment Declined</p>
              <p className="text-xs text-[#84918D]">
                Simulated failure demo screen. Retry or choose another method.
              </p>
              <div className="flex justify-center gap-2">
                <Button variant="outline" onClick={() => setPayResult("idle")}>
                  Try Again
                </Button>
                <Button variant="ghost" onClick={() => setPayModalOpen(false)}>
                  Close
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Transaction Details */}
      <Dialog open={Boolean(selectedTx)} onOpenChange={(o) => !o && setSelectedTx(null)}>
        <DialogContent className="max-w-sm">
          {selectedTx && (
            <>
              <DialogHeader>
                <DialogTitle>Transaction Details</DialogTitle>
                <DialogDescription>{selectedTx.receiptNo}</DialogDescription>
              </DialogHeader>
              <div className="space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#84918D]">Plan</span>
                  <span className="font-semibold">{selectedTx.planName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#84918D]">Method</span>
                  <span>{selectedTx.method}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#84918D]">Reference</span>
                  <span className="font-mono">{selectedTx.referenceId}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#84918D]">GST (Demo)</span>
                  <span>{formatINR(selectedTx.gstAmount)}</span>
                </div>
                <div className="flex justify-between border-t border-[#E4EAE5] pt-2 text-sm font-bold">
                  <span>Total Amount</span>
                  <span>{formatINR(selectedTx.amount)}</span>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Invoice Modal */}
      <Dialog open={Boolean(selectedInvoice)} onOpenChange={(o) => !o && setSelectedInvoice(null)}>
        <DialogContent className="max-w-md">
          {selectedInvoice && (
            <>
              <DialogHeader>
                <DialogTitle>Demo Tax Invoice — {selectedInvoice.invoiceNo}</DialogTitle>
                <DialogDescription>GSTIN {selectedInvoice.gstin} (Demo Sample)</DialogDescription>
              </DialogHeader>
              <div className="rounded-xl border border-[#E4EAE5] p-4 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#84918D]">Taxable Subtotal</span>
                  <span>{formatINR(selectedInvoice.subtotal)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#84918D]">CGST (9%) + SGST (9%)</span>
                  <span>{formatINR(selectedInvoice.cgst + selectedInvoice.sgst)}</span>
                </div>
                <div className="flex justify-between border-t border-[#E4EAE5] pt-2 text-sm font-bold">
                  <span>Invoice Total</span>
                  <span className="text-[#075B55]">{formatINR(selectedInvoice.total)}</span>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
