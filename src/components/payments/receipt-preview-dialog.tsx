"use client";

import React from "react";
import { Download, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { StatusBadge } from "@/components/shared/status-badge";
import { GymOrganization, Invoice } from "@/types/gym";
import { formatDate, formatINR } from "@/lib/format";
import { toast } from "sonner";

export function ReceiptPreviewDialog({
  open,
  onOpenChange,
  invoice,
  gym,
  branchName,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  invoice: Invoice | null;
  gym?: GymOrganization;
  branchName: string;
}) {
  if (!invoice) return null;

  const paid = invoice.amountPaid ?? (invoice.status === "Paid" ? invoice.total : 0);
  const balance = invoice.balanceDue ?? Math.max(0, invoice.total - paid);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Indian GST Tax Invoice — {invoice.invoiceNo}</DialogTitle>
          <DialogDescription>SAC 999723 (Fitness &amp; Wellness Services) · Demo GST Preview</DialogDescription>
        </DialogHeader>

        <div className="rounded-xl border border-[#E4EAE5] bg-white p-5 space-y-4 text-xs">
          {/* Header */}
          <div className="flex flex-col gap-2 border-b border-[#E4EAE5] pb-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <p className="text-base font-bold text-[#202C2B]">{gym?.legalName ?? "IronPeak Wellness Pvt. Ltd."}</p>
              <p className="text-[#84918D]">{branchName} · {gym?.address}</p>
              <p className="mt-1 font-mono text-[11px] font-semibold text-[#202C2B]">
                GSTIN: {invoice.gstin}
              </p>
            </div>
            <div className="sm:text-right">
              <StatusBadge status={invoice.status} />
              <p className="mt-1.5 font-mono text-[#84918D]">Invoice: {invoice.invoiceNo}</p>
              <p className="font-mono text-[#84918D]">Date: {formatDate(invoice.issueDate)}</p>
            </div>
          </div>

          {/* Member Details */}
          <div className="grid grid-cols-2 gap-3 rounded-lg bg-[#EEF2EA] p-3 border border-[#E4EAE5]">
            <div>
              <p className="text-[10px] uppercase tracking-wider text-[#84918D]">Billed To</p>
              <p className="mt-0.5 font-semibold text-[#202C2B]">{invoice.memberName}</p>
              <p className="font-mono text-[#84918D]">{invoice.memberPhone}</p>
            </div>
            <div className="text-right">
              <p className="text-[10px] uppercase tracking-wider text-[#84918D]">Payment Info</p>
              <p className="mt-0.5 font-semibold text-[#202C2B]">{invoice.paymentMethod ?? "UPI / Desk"}</p>
              <p className="text-[#84918D]">Due Date: {formatDate(invoice.dueDate)}</p>
            </div>
          </div>

          {/* Line Items */}
          <div className="border-t border-b border-[#E4EAE5] py-3 space-y-2">
            <div className="flex justify-between font-semibold text-[#202C2B]">
              <span>{invoice.planName}</span>
              <span className="font-mono tabular-nums">{formatINR(invoice.subtotal)}</span>
            </div>
            {(invoice.discount ?? 0) > 0 && (
              <div className="flex justify-between text-[#27845C]">
                <span>Discount Applied</span>
                <span className="font-mono tabular-nums">-{formatINR(invoice.discount ?? 0)}</span>
              </div>
            )}
            <div className="flex justify-between text-[#84918D]">
              <span>CGST @ 9%</span>
              <span className="font-mono tabular-nums">{formatINR(invoice.cgst)}</span>
            </div>
            <div className="flex justify-between text-[#84918D]">
              <span>SGST @ 9%</span>
              <span className="font-mono tabular-nums">{formatINR(invoice.sgst)}</span>
            </div>
          </div>

          {/* Totals */}
          <div className="space-y-1.5">
            <div className="flex justify-between text-sm font-bold text-[#202C2B]">
              <span>Total Invoice Amount</span>
              <span className="font-mono tabular-nums">{formatINR(invoice.total)}</span>
            </div>
            <div className="flex justify-between text-[#27845C]">
              <span>Amount Paid</span>
              <span className="font-mono font-semibold tabular-nums">{formatINR(paid)}</span>
            </div>
            <div className="flex justify-between text-[#D96C6C]">
              <span>Balance Due</span>
              <span className="font-mono font-semibold tabular-nums">{formatINR(balance)}</span>
            </div>
          </div>

          <p className="pt-2 text-[10px] text-[#A3ADA8] border-t border-[#EEF2EA]">
            Demo Invoice Preview — Generated locally by PulseFit OS for frontend demonstration.
          </p>
        </div>

        <div className="flex justify-end gap-2">
          <Button
            variant="outline"
            onClick={() => {
              window.print();
              toast.info("Opened browser print preview");
            }}
          >
            <Printer className="h-4 w-4" />
            Print
          </Button>
          <Button
            onClick={() => toast.success(`Simulated PDF download for ${invoice.invoiceNo}`)}
          >
            <Download className="h-4 w-4" />
            Download PDF
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
