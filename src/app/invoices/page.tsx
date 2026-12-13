"use client";

import React, { useMemo, useState } from "react";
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
import { useTenantContext } from "@/hooks/useFilteredData";
import { Invoice } from "@/types/gym";
import { formatDate, formatINR } from "@/lib/format";
import { toast } from "sonner";

export default function InvoicesPage() {
  const { activeGym, activeGymId, filterByScope, getBranchName } = useTenantContext();
  const invoices = useGymStore((s) => s.invoices);
  const members = useGymStore((s) => s.members);
  const createInvoice = useGymStore((s) => s.createInvoice);
  const markInvoicePaid = useGymStore((s) => s.markInvoicePaid);

  const [statusFilter, setStatusFilter] = useState("all");
  const [createOpen, setCreateOpen] = useState(false);
  const [previewInv, setPreviewInv] = useState<Invoice | null>(null);

  const [memberId, setMemberId] = useState("");
  const [planName, setPlanName] = useState("Personal Training 12 Sessions");
  const [totalAmount, setTotalAmount] = useState(20000);
  const [discount, setDiscount] = useState(0);
  const [amountPaid, setAmountPaid] = useState(20000);
  const [paymentMethod, setPaymentMethod] = useState("UPI");

  const scopedInvoices = useMemo(() => {
    return filterByScope(invoices).filter((i) => statusFilter === "all" || i.status === statusFilter);
  }, [filterByScope, invoices, statusFilter]);

  const scopedMembers = useMemo(() => filterByScope(members), [filterByScope, members]);

  const totalBilled = scopedInvoices.reduce((s, i) => s + i.total, 0);
  const totalCgst = scopedInvoices.reduce((s, i) => s + i.cgst, 0);
  const totalSgst = scopedInvoices.reduce((s, i) => s + i.sgst, 0);
  const unpaidCount = scopedInvoices.filter((i) => i.status !== "Paid").length;

  const netTotal = Math.max(0, totalAmount - discount);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const mem = members.find((m) => m.id === (memberId || scopedMembers[0]?.id));
    if (!mem) return;
    const subtotal = Math.round(netTotal / 1.18);
    const gst = netTotal - subtotal;
    const cgst = Math.round(gst / 2);
    const sgst = gst - cgst;
    const paid = Math.min(netTotal, Math.max(0, amountPaid));
    const balance = Math.max(0, netTotal - paid);
    const status: Invoice["status"] = balance === 0 ? "Paid" : paid > 0 ? "Partially Paid" : "Pending";

    createInvoice({
      gymId: activeGymId,
      branchId: mem.branchId,
      memberId: mem.id,
      memberName: mem.fullName,
      memberPhone: mem.phone,
      planName,
      subtotal,
      discount,
      cgst,
      sgst,
      total: netTotal,
      amountPaid: paid,
      balanceDue: balance,
      paymentMethod,
      issueDate: "2026-12-11",
      dueDate: balance > 0 ? "2026-12-18" : "2026-12-11",
      status,
      gstin: activeGym?.gstin ?? "29AABCI4821M1Z5",
    });
    toast.success(`Generated GST tax invoice for ${mem.fullName}`);
    setCreateOpen(false);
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
      header: "CGST + SGST (18%)",
      render: (i) => (
        <span className="text-xs font-mono text-[#84918D] tabular-nums">
          {formatINR(i.cgst)} + {formatINR(i.sgst)}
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
                markInvoicePaid(i.id);
                toast.success(`Marked ${i.invoiceNo} as Paid`);
              }}
            >
              <Check className="h-3.5 w-3.5 text-[#27845C]" />
              Mark Paid
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Invoices & GST Management"
        description="Generate, preview, print, and track paid, partially paid, and unpaid Indian GST invoices."
        actions={
          <div className="flex gap-2">
            <Button
              variant="outline"
              onClick={() => toast.success("Exported GSTR-1 demo summary CSV for December 2026")}
            >
              <FileSpreadsheet className="h-4 w-4" />
              Export GSTR-1
            </Button>
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" />
              Generate Invoice
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard title="Gross Billed" value={formatINR(totalBilled)} icon={IndianRupee} accent />
        <KpiCard title="CGST (9% Demo)" value={formatINR(totalCgst)} icon={FileText} />
        <KpiCard title="SGST (9% Demo)" value={formatINR(totalSgst)} icon={FileText} />
        <KpiCard title="Unpaid / Partial" value={unpaidCount} deltaType="down" delta="Follow-up" icon={FileSpreadsheet} />
      </div>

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

      {/* Generate Invoice Modal */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Generate GST Tax Invoice</DialogTitle>
            <DialogDescription>Auto-calculates 9% CGST + 9% SGST and tracks partial/full balance.</DialogDescription>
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
                <Label>Gross Amount (₹)</Label>
                <Input type="number" value={totalAmount} onChange={(e) => setTotalAmount(Number(e.target.value))} min={100} required />
              </div>
              <div className="space-y-1">
                <Label>Discount (₹)</Label>
                <Input type="number" value={discount} onChange={(e) => setDiscount(Number(e.target.value))} min={0} />
              </div>
              <div className="space-y-1">
                <Label>Amount Paid (₹)</Label>
                <Input type="number" value={amountPaid} onChange={(e) => setAmountPaid(Number(e.target.value))} min={0} max={netTotal} />
              </div>
              <div className="space-y-1">
                <Label>Payment Method</Label>
                <SelectField
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  options={["UPI", "Cash", "Credit/Debit Card", "Bank Transfer", "Razorpay"].map((m) => ({
                    label: m,
                    value: m,
                  }))}
                />
              </div>
            </div>
            <div className="rounded-lg bg-[#EEF2EA] p-3 space-y-1 border border-[#E4EAE5]">
              <div className="flex justify-between">
                <span className="text-[#84918D]">Net Invoice Total (incl. 18% GST):</span>
                <span className="font-mono font-bold">{formatINR(netTotal)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#84918D]">Balance Due:</span>
                <span className="font-mono font-semibold text-[#D96C6C]">
                  {formatINR(Math.max(0, netTotal - amountPaid))}
                </span>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
              <Button type="submit">Generate Invoice</Button>
            </div>
          </form>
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
