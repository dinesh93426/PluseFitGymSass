"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { FileText, Plus, RotateCcw } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PaymentsDashboardView } from "@/components/payments/payments-dashboard";
import { TransactionsTableView } from "@/components/payments/transactions-table";
import { RecordPaymentForm } from "@/components/payments/record-payment-form";
import { PendingDuesView } from "@/components/payments/pending-dues-view";
import {
  GstFinancialReportsView,
  RefundsManagementView,
} from "@/components/payments/refunds-and-reports";
import { ReceiptPreviewDialog } from "@/components/payments/receipt-preview-dialog";
import { WhatsAppPaymentRequestsCard } from "@/components/payments/whatsapp-payment-requests-card";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { Invoice, PaymentTransaction } from "@/types/gym";
import { formatINR } from "@/lib/format";
import { toast } from "sonner";

export default function PaymentsPage() {
  const { activeGym, activeGymId, filterByScope, getBranchName } = useTenantContext();
  const payments = useGymStore((s) => s.payments);
  const invoices = useGymStore((s) => s.invoices);
  const refunds = useGymStore((s) => s.refunds);
  const members = useGymStore((s) => s.members);
  const plans = useGymStore((s) => s.plans);
  const initiateSimulatedRefund = useGymStore((s) => s.initiateSimulatedRefund);

  const [tab, setTab] = useState("dashboard");
  const [previewInvoice, setPreviewInvoice] = useState<Invoice | null>(null);
  const [refundTarget, setRefundTarget] = useState<PaymentTransaction | null>(null);
  const [refundAmt, setRefundAmt] = useState(0);
  const [refundReason, setRefundReason] = useState("Member cancellation / billing adjustment");

  const scopedPayments = useMemo(() => filterByScope(payments), [filterByScope, payments]);
  const scopedInvoices = useMemo(() => filterByScope(invoices), [filterByScope, invoices]);
  const scopedRefunds = useMemo(() => filterByScope(refunds), [filterByScope, refunds]);
  const scopedMembers = useMemo(() => filterByScope(members), [filterByScope, members]);
  const gymPlans = useMemo(() => plans.filter((p) => p.gymId === activeGymId), [plans, activeGymId]);

  const duesCount = scopedPayments.filter(
    (p) => p.status === "Pending" || p.status === "Overdue" || p.status === "Partially Paid"
  ).length;

  const openReceiptForPayment = (p: PaymentTransaction) => {
    const subtotal = p.subtotal ?? Math.round(p.amount / 1.18);
    const gst = p.gstAmount || p.amount - subtotal;
    const cgst = Math.round(gst / 2);
    const sgst = gst - cgst;
    const paid = p.amountPaid ?? (p.status === "Paid" ? p.amount : 0);

    setPreviewInvoice({
      id: p.id,
      invoiceNo: p.receiptNo,
      gymId: p.gymId,
      branchId: p.branchId,
      memberId: p.memberId,
      memberName: p.memberName,
      memberPhone: members.find((m) => m.id === p.memberId)?.phone ?? "+91 98450 00000",
      planName: p.planName,
      subtotal,
      discount: p.discountAmount ?? 0,
      cgst,
      sgst,
      total: p.amount,
      amountPaid: paid,
      balanceDue: Math.max(0, p.amount - paid),
      paymentMethod: p.method,
      issueDate: p.date,
      dueDate: p.dueDate ?? p.date,
      status: p.status === "Refunded" ? "Paid" : p.status,
      gstin: activeGym?.gstin ?? "29AABCI4821M1Z5",
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payments & Billing"
        description="Complete revenue analytics, transactions, dues recovery, simulated refunds, and GST reporting."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/invoices">
              <Button variant="outline">
                <FileText className="h-4 w-4" />
                GST Invoices
              </Button>
            </Link>
            <Button onClick={() => setTab("record")}>
              <Plus className="h-4 w-4" />
              Record Payment
            </Button>
          </div>
        }
      />

      <WhatsAppPaymentRequestsCard />

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="w-full justify-start overflow-x-auto">
          <TabsTrigger value="dashboard">Dashboard</TabsTrigger>
          <TabsTrigger value="transactions">All Transactions ({scopedPayments.length})</TabsTrigger>
          <TabsTrigger value="record">Record Payment</TabsTrigger>
          <TabsTrigger value="dues">Pending Dues ({duesCount})</TabsTrigger>
          <TabsTrigger value="refunds">Refunds ({scopedRefunds.length})</TabsTrigger>
          <TabsTrigger value="reports">GST &amp; Reports</TabsTrigger>
        </TabsList>

        <TabsContent value="dashboard">
          <PaymentsDashboardView
            payments={scopedPayments}
            refunds={scopedRefunds}
            onOpenDues={() => setTab("dues")}
          />
        </TabsContent>

        <TabsContent value="transactions">
          <TransactionsTableView
            payments={scopedPayments}
            onPreviewReceipt={openReceiptForPayment}
            onInitiateRefund={(p) => {
              setRefundTarget(p);
              setRefundAmt(p.amount);
            }}
          />
        </TabsContent>

        <TabsContent value="record">
          <RecordPaymentForm
            members={scopedMembers}
            plans={gymPlans}
            onSuccess={() => setTab("transactions")}
          />
        </TabsContent>

        <TabsContent value="dues">
          <PendingDuesView payments={scopedPayments} members={scopedMembers} />
        </TabsContent>

        <TabsContent value="refunds">
          <RefundsManagementView refunds={scopedRefunds} payments={scopedPayments} />
        </TabsContent>

        <TabsContent value="reports">
          <GstFinancialReportsView
            payments={scopedPayments}
            invoices={scopedInvoices}
            refunds={scopedRefunds}
          />
        </TabsContent>
      </Tabs>

      {/* Receipt Preview Dialog */}
      <ReceiptPreviewDialog
        open={!!previewInvoice}
        onOpenChange={(o) => !o && setPreviewInvoice(null)}
        invoice={previewInvoice}
        gym={activeGym}
        branchName={previewInvoice ? getBranchName(previewInvoice.branchId) : "Main Branch"}
      />

      {/* Row Refund Confirmation Dialog */}
      <Dialog open={!!refundTarget} onOpenChange={(o) => !o && setRefundTarget(null)}>
        <DialogContent className="max-w-md">
          {refundTarget && (
            <>
              <DialogHeader>
                <DialogTitle>Record Simulated Refund — {refundTarget.receiptNo}</DialogTitle>
                <DialogDescription>
                  Frontend simulation only (max {formatINR(refundTarget.amount)}). No actual gateway refund occurs.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3 text-xs">
                <div className="space-y-1">
                  <Label>Refund Amount (₹)</Label>
                  <Input
                    type="number"
                    min={1}
                    max={refundTarget.amount}
                    value={refundAmt}
                    onChange={(e) => setRefundAmt(Number(e.target.value))}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Reason</Label>
                  <Textarea value={refundReason} onChange={(e) => setRefundReason(e.target.value)} rows={2} />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Button variant="outline" onClick={() => setRefundTarget(null)}>Cancel</Button>
                  <Button
                    variant="destructive"
                    onClick={() => {
                      const res = initiateSimulatedRefund(refundTarget.id, refundAmt, refundReason);
                      if (!res.ok) {
                        toast.error(res.message);
                        return;
                      }
                      toast.success(res.message);
                      setRefundTarget(null);
                    }}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Confirm Simulated Refund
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
