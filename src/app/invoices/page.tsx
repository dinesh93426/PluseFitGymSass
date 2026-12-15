"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Check, Eye, FileSpreadsheet, FileText, IndianRupee, Plus } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { KpiCard } from "@/components/shared/kpi-card";
import { DataTable, ColumnDef } from "@/components/shared/data-table";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SelectField } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ReceiptPreviewDialog } from "@/components/payments/receipt-preview-dialog";
import { useGymStore } from "@/store/useGymStore";
import { useAuthStore } from "@/store/useAuthStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { paymentsService } from "@/services/payments.service";
import { Invoice } from "@/types/gym";
import { mapInvoice } from "@/lib/backend-mappers";
import { formatDate, formatINR } from "@/lib/format";
import { toast } from "sonner";

export default function InvoicesPage() {
  const { activeGym, activeBranchId, filterByScope, getBranchName } = useTenantContext();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const members = useGymStore((s) => s.members);
  const hydrateFromBackend = useGymStore((s) => s.hydrateFromBackend);

  const [liveInvoices, setLiveInvoices] = useState<Invoice[] | null>(null);
  const [invoiceLoadError, setInvoiceLoadError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState("all");
  const [createOpen, setCreateOpen] = useState(false);
  const [previewInv, setPreviewInv] = useState<Invoice | null>(null);
  const [settleInvoice, setSettleInvoice] = useState<Invoice | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [settlementMethod, setSettlementMethod] = useState("UPI");
  const [collectionAmount, setCollectionAmount] = useState(0);
  const [taxSettings, setTaxSettings] = useState<{
    gstEnabled: boolean;
    defaultTaxRatePct: number;
    defaultTaxMode: "EXCLUSIVE" | "INCLUSIVE";
  } | null>(null);
  const [taxSettingsError, setTaxSettingsError] = useState<string | null>(null);

  const [memberId, setMemberId] = useState("");
  const [planName, setPlanName] = useState("");
  const [totalAmount, setTotalAmount] = useState(0);
  const [discount, setDiscount] = useState(0);
  const [amountPaid, setAmountPaid] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState("UPI");

  const refreshInvoices = React.useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const result = await paymentsService.listInvoices({
        branchId: activeBranchId === "all" ? undefined : activeBranchId,
        limit: 100,
      });
      setLiveInvoices(result.items.map((invoice) => mapInvoice(invoice, activeGym.id)));
      setInvoiceLoadError(null);
    } catch (error) {
      setInvoiceLoadError(error instanceof Error ? error.message : "Could not load invoices.");
    }
  }, [activeBranchId, activeGym.id, isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated) return;
    void hydrateFromBackend();
    const refreshId = window.setTimeout(() => void refreshInvoices(), 0);
    return () => window.clearTimeout(refreshId);
  }, [hydrateFromBackend, isAuthenticated, refreshInvoices]);

  useEffect(() => {
    if (!isAuthenticated) return;
    void paymentsService
      .getTaxSettings()
      .then(setTaxSettings)
      .catch((error) => {
        setTaxSettingsError(error instanceof Error ? error.message : "Could not load tax settings.");
      });
  }, [activeGym.id, isAuthenticated]);

  const scopedInvoices = useMemo(() => {
    if (!isAuthenticated || !liveInvoices) return [];
    return filterByScope(liveInvoices).filter((i) => statusFilter === "all" || i.status === statusFilter);
  }, [filterByScope, isAuthenticated, liveInvoices, statusFilter]);

  const scopedMembers = useMemo(
    () => (isAuthenticated ? filterByScope(members) : []),
    [filterByScope, isAuthenticated, members]
  );

  const totalBilled = scopedInvoices.reduce((s, i) => s + i.total, 0);
  const totalGst = scopedInvoices.reduce((s, i) => s + i.cgst + i.sgst + (i.igst ?? 0), 0);
  const totalCollected = scopedInvoices.reduce((s, i) => s + (i.amountPaid ?? 0), 0);
  const unpaidCount = scopedInvoices.filter((i) => i.status !== "Paid").length;

  const taxableAmount = Math.max(0, totalAmount - discount);
  const estimatedTotal =
    taxSettings === null
      ? null
      : Math.round(
          (taxSettings.gstEnabled && taxSettings.defaultTaxMode === "EXCLUSIVE"
            ? taxableAmount * (1 + taxSettings.defaultTaxRatePct / 100)
            : taxableAmount) * 100
        ) / 100;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthenticated) {
      toast.error("Sign in to create invoices in live data.");
      return;
    }
    if (!taxSettings) {
      toast.error(taxSettingsError || "Tax settings are still loading. Try again shortly.");
      return;
    }
    const mem = members.find((m) => m.id === (memberId || scopedMembers[0]?.id));
    if (!mem) {
      toast.error("Select a live member before creating an invoice.");
      return;
    }
    if (
      totalAmount <= 0 ||
      discount < 0 ||
      discount > totalAmount ||
      amountPaid < 0 ||
      (estimatedTotal !== null && amountPaid > estimatedTotal)
    ) {
      toast.error("Check the amount, discount, and payment values.");
      return;
    }

    setIsSaving(true);
    try {
      const issueDate = new Date();
      const dueDate = new Date(issueDate);
      dueDate.setDate(dueDate.getDate() + 7);
      const invoice = await paymentsService.createInvoice({
        memberId: mem.id,
        branchId: mem.branchId,
        issueDate: issueDate.toISOString(),
        dueDate: dueDate.toISOString(),
        issueImmediately: true,
        items: [
          {
            description: planName.trim() || "Membership / Service",
            quantity: 1,
            unitPriceInr: totalAmount,
            discountInr: discount,
          },
        ],
      });
      if (typeof invoice.id !== "string") {
        throw new Error("Invoice was created, but the server did not return its ID.");
      }

      const actualTotal = Number(invoice.totalInr);
      if (amountPaid > actualTotal) {
        await Promise.all([hydrateFromBackend(), refreshInvoices()]);
        toast.error(
          `Invoice created, but the entered payment (${formatINR(amountPaid)}) exceeds the actual total (${formatINR(actualTotal)}). Record a valid payment amount.`
        );
        return;
      }
      if (amountPaid > 0) {
        const methodMap = {
          UPI: "UPI",
          Cash: "CASH",
          "Credit/Debit Card": "CARD",
          "Bank Transfer": "BANK_TRANSFER",
        } as const;
        await paymentsService.createPayment({
          memberId: mem.id,
          branchId: mem.branchId,
          invoiceId: invoice.id,
          allocations: [{ invoiceId: invoice.id, amountInr: amountPaid }],
          amountInr: amountPaid,
          method: methodMap[paymentMethod as keyof typeof methodMap],
          status: "SUCCESS",
          idempotencyKey: `invoice-payment-${crypto.randomUUID()}`,
        });
      }

      await Promise.all([hydrateFromBackend(), refreshInvoices()]);
      toast.success(`Generated live GST invoice for ${mem.fullName}`);
      setCreateOpen(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not create the invoice.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleRecordPayment = async () => {
    if (!settleInvoice || !isAuthenticated) return;
    const balanceDue =
      settleInvoice.balanceDue ??
      Math.max(0, settleInvoice.total - (settleInvoice.amountPaid ?? 0));
    if (collectionAmount <= 0 || collectionAmount > balanceDue) {
      toast.error(`Enter an amount between ₹0.01 and ${formatINR(balanceDue)}.`);
      return;
    }

    setIsSaving(true);
    try {
      const methodMap = {
        UPI: "UPI",
        Cash: "CASH",
        "Credit/Debit Card": "CARD",
        "Bank Transfer": "BANK_TRANSFER",
      } as const;
      await paymentsService.createPayment({
        memberId: settleInvoice.memberId,
        branchId: settleInvoice.branchId,
        invoiceId: settleInvoice.id,
        allocations: [{ invoiceId: settleInvoice.id, amountInr: collectionAmount }],
        amountInr: collectionAmount,
        method: methodMap[settlementMethod as keyof typeof methodMap],
        status: "SUCCESS",
        idempotencyKey: `invoice-payment-${crypto.randomUUID()}`,
      });
      await Promise.all([hydrateFromBackend(), refreshInvoices()]);
      toast.success(
        collectionAmount >= balanceDue
          ? `Invoice ${settleInvoice.invoiceNo} is fully paid.`
          : `Payment recorded for invoice ${settleInvoice.invoiceNo}.`
      );
      setSettleInvoice(null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not record the payment.");
    } finally {
      setIsSaving(false);
    }
  };

  const columns: ColumnDef<Invoice>[] = [
    {
      key: "no",
      header: "Invoice No",
      sortable: true,
      sortValue: (i) => i.invoiceNo,
      render: (i) => <span className="font-mono text-xs font-semibold">{i.invoiceNo}</span>,
    },
    {
      key: "member",
      header: "Member",
      render: (i) => (
        <div>
          <p className="font-medium">{i.memberName}</p>
          <p className="text-xs text-[#84918D]">{i.planName}</p>
        </div>
      ),
    },
    {
      key: "tax",
      header: "GST Amount",
      render: (i) => (
        <span className="text-xs font-mono text-[#84918D] tabular-nums">
          {(i.igst ?? 0) > 0
            ? `${formatINR(i.igst ?? 0)} IGST`
            : `${formatINR(i.cgst)} CGST + ${formatINR(i.sgst)} SGST`}
        </span>
      ),
    },
    {
      key: "total",
      header: "Total / Balance",
      sortable: true,
      sortValue: (i) => i.total,
      render: (i) => {
        const paid = i.amountPaid ?? (i.status === "Paid" ? i.total : 0);
        const bal = i.balanceDue ?? Math.max(0, i.total - paid);
        return (
          <div>
            <p className="font-semibold tabular-nums">{formatINR(i.total)}</p>
            {bal > 0 && <p className="text-[10px] text-[#D96C6C] tabular-nums">Bal: {formatINR(bal)}</p>}
          </div>
        );
      },
    },
    {
      key: "date",
      header: "Issue Date",
      render: (i) => <span className="text-xs text-[#84918D]">{formatDate(i.issueDate)}</span>,
    },
    {
      key: "status",
      header: "Status",
      render: (i) => <StatusBadge status={i.status} />,
    },
    {
      key: "actions",
      header: "Actions",
      className: "text-right",
      render: (i) => (
        <div className="flex items-center justify-end gap-1">
          <Button size="icon" variant="ghost" onClick={() => setPreviewInv(i)} title="Preview GST Invoice">
            <Eye className="h-3.5 w-3.5" />
          </Button>
          {i.status !== "Paid" && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setCollectionAmount(
                  i.balanceDue ?? Math.max(0, i.total - (i.amountPaid ?? 0))
                );
                setSettleInvoice(i);
              }}
            >
              <Check className="h-3.5 w-3.5 text-[#27845C]" />
              Record Payment
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="invoice-dashboard space-y-6">
      <div className="invoice-heading">
        <PageHeader
          title="Invoices & GST Management"
          description="Generate, preview, print, and track paid, partially paid, and unpaid Indian GST invoices."
          actions={
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" />
              Generate Invoice
            </Button>
          }
        />
      </div>

      <div className="invoice-summary-grid grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard title="Gross Billed" value={formatINR(totalBilled)} icon={IndianRupee} accent />
        <KpiCard title="GST" value={formatINR(totalGst)} icon={FileText} />
        <KpiCard title="Collected" value={formatINR(totalCollected)} icon={Check} />
        <KpiCard title="Unpaid / Partial" value={unpaidCount} deltaType="down" delta="Follow-up" icon={FileSpreadsheet} />
      </div>

      {invoiceLoadError ? (
        <p role="alert" className="rounded-lg border border-[#F2D77A] bg-[#FAF3D4] p-3 text-xs text-[#B45309]">
          Live invoices could not be loaded: {invoiceLoadError}
        </p>
      ) : liveInvoices === null ? (
        <p className="text-xs text-[#84918D]">Loading live invoices…</p>
      ) : null}

      <div className="invoice-list-panel">
        <DataTable
          data={scopedInvoices}
          columns={columns}
          searchPlaceholder="Search invoice number or member..."
          searchPredicate={(i, q) =>
            i.invoiceNo.toLowerCase().includes(q) ||
            i.memberName.toLowerCase().includes(q) ||
            i.planName.toLowerCase().includes(q)
          }
          toolbar={
            <SelectField
              aria-label="Filter invoice status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              options={[
                { label: "All Statuses", value: "all" },
                { label: "Paid", value: "Paid" },
                { label: "Partially Paid", value: "Partially Paid" },
                { label: "Pending", value: "Pending" },
                { label: "Overdue", value: "Overdue" },
              ]}
              className="w-40"
            />
          }
        />
      </div>

      {/* Generate Invoice Modal */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Generate GST Tax Invoice</DialogTitle>
            <DialogDescription>
              Invoice taxes and balances are calculated and stored by the billing service.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-3 text-xs">
            <div className="space-y-1">
              <Label>Member</Label>
              <SelectField
                value={memberId || scopedMembers[0]?.id || ""}
                onChange={(e) => setMemberId(e.target.value)}
                options={scopedMembers.map((m) => ({ label: `${m.fullName} (${m.memberCode})`, value: m.id }))}
              />
            </div>
            <div className="space-y-1">
              <Label>Service / Plan Name</Label>
              <Input value={planName} onChange={(e) => setPlanName(e.target.value)} required />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Base Amount (₹)</Label>
                <Input type="number" value={totalAmount} onChange={(e) => setTotalAmount(Number(e.target.value))} min={0.01} step="0.01" required />
              </div>
              <div className="space-y-1">
                <Label>Discount (₹)</Label>
                <Input type="number" value={discount} onChange={(e) => setDiscount(Number(e.target.value))} min={0} />
              </div>
              <div className="space-y-1">
                <Label>Amount Paid (₹)</Label>
                <Input
                  type="number"
                  value={amountPaid}
                  onChange={(e) => setAmountPaid(Number(e.target.value))}
                  min={0}
                  max={estimatedTotal ?? undefined}
                />
              </div>
              <div className="space-y-1">
                <Label>Payment Method</Label>
                <SelectField
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  options={["UPI", "Cash", "Credit/Debit Card", "Bank Transfer"].map((m) => ({
                    label: m,
                    value: m,
                  }))}
                />
              </div>
            </div>
            <div className="rounded-lg bg-[#EEF2EA] p-3 space-y-1 border border-[#E4EAE5]">
              <div className="flex justify-between">
                <span className="text-[#84918D]">Estimated Total (incl. GST):</span>
                <span className="font-mono font-bold">
                  {estimatedTotal === null
                    ? taxSettingsError || "Loading tax settings…"
                    : formatINR(estimatedTotal)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#84918D]">Balance Due:</span>
                <span className="font-mono font-semibold text-[#D96C6C]">
                  {formatINR(Math.max(0, (estimatedTotal ?? 0) - amountPaid))}
                </span>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={isSaving}>
                {isSaving ? "Saving..." : "Generate Invoice"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!settleInvoice} onOpenChange={(open) => !open && setSettleInvoice(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Record Invoice Payment</DialogTitle>
            <DialogDescription>
              {settleInvoice
                ? `${settleInvoice.invoiceNo} · ${settleInvoice.memberName}`
                : "Record a payment against this invoice."}
            </DialogDescription>
          </DialogHeader>
          {settleInvoice && (
            <div className="space-y-4">
              <div className="space-y-1">
                <Label>Amount Received (₹)</Label>
                <Input
                  type="number"
                  min={0.01}
                  step="0.01"
                  max={
                    settleInvoice.balanceDue ??
                    Math.max(0, settleInvoice.total - (settleInvoice.amountPaid ?? 0))
                  }
                  value={collectionAmount}
                  onChange={(e) => setCollectionAmount(Number(e.target.value))}
                />
                <p className="text-[11px] text-[#84918D]">
                  Balance due:{" "}
                  {formatINR(
                    settleInvoice.balanceDue ??
                      Math.max(0, settleInvoice.total - (settleInvoice.amountPaid ?? 0))
                  )}
                </p>
              </div>
              <div className="space-y-1">
                <Label>Payment Method</Label>
                <SelectField
                  value={settlementMethod}
                  onChange={(e) => setSettlementMethod(e.target.value)}
                  options={["UPI", "Cash", "Credit/Debit Card", "Bank Transfer"].map((method) => ({
                    label: method,
                    value: method,
                  }))}
                />
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setSettleInvoice(null)}>
                  Cancel
                </Button>
                <Button type="button" disabled={isSaving} onClick={() => void handleRecordPayment()}>
                  {isSaving ? "Recording..." : "Record Payment"}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <ReceiptPreviewDialog
        open={!!previewInv}
        onOpenChange={(o) => !o && setPreviewInv(null)}
        invoice={previewInv}
        gym={activeGym}
        branchName={previewInv ? getBranchName(previewInv.branchId) : "Main Branch"}
      />
    </div>
  );
}
