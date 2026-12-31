"use client";

import React, { useMemo, useState } from "react";
import { Download, Info, Plus, RotateCcw } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SelectField } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { StatusBadge } from "@/components/shared/status-badge";
import { KpiCard } from "@/components/shared/kpi-card";
import { useGymStore } from "@/store/useGymStore";
import { Invoice, PaymentTransaction, RefundRecord } from "@/types/gym";
import { formatDate, formatINR } from "@/lib/format";
import { toast } from "sonner";

export function RefundsManagementView({
  refunds,
  payments,
}: {
  refunds: RefundRecord[];
  payments: PaymentTransaction[];
}) {
  const initiateSimulatedRefund = useGymStore((s) => s.initiateSimulatedRefund);
  const [open, setOpen] = useState(false);

  const refundableTxns = payments.filter((p) => p.status === "Paid");
  const [txnId, setTxnId] = useState(refundableTxns[0]?.id ?? "");
  const [refundAmount, setRefundAmount] = useState(refundableTxns[0]?.amount ?? 2700);
  const [reason, setReason] = useState("Member relocation / duplicate billing");

  const handleConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    const res = initiateSimulatedRefund(txnId || refundableTxns[0]?.id, refundAmount, reason);
    if (!res.ok) {
      toast.error(res.message);
      return;
    }
    toast.success(res.message);
    setOpen(false);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-xl border border-[#CFE0EC] bg-[#EBF3F8] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2.5 text-xs text-[#4D7FA4]">
          <Info className="h-4 w-4 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Frontend Refund Simulation Mode</p>
            <p className="text-[#1E40AF]">
              Refunds recorded here update local ledger state only — no actual Razorpay or bank refund is executed.
            </p>
          </div>
        </div>
        <Button size="sm" onClick={() => setOpen(true)} disabled={refundableTxns.length === 0}>
          <Plus className="h-3.5 w-3.5" />
          Initiate Simulated Refund
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Refund History ({refunds.length})</CardTitle>
          <CardDescription>Simulated reversal entries linked to original payment receipts</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {refunds.length === 0 ? (
            <p className="py-8 text-center text-xs text-[#84918D]">No refunds recorded yet.</p>
          ) : (
            <>
              <div className="divide-y divide-[#EEF2EA] md:hidden">
                {refunds.map((r) => (
                  <div key={r.id} className="py-3 space-y-1.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-mono font-semibold text-[#202C2B]">{r.receiptNo}</p>
                        <p className="font-medium text-[#202C2B]">{r.memberName}</p>
                      </div>
                      <StatusBadge status={r.status} />
                    </div>
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-mono text-[#D96C6C] font-semibold">Refund: {formatINR(r.refundAmount)}</span>
                      <span className="font-mono text-[#84918D]">{formatDate(r.refundDate)}</span>
                    </div>
                    <p className="text-[11px] text-[#84918D]">{r.reason}</p>
                  </div>
                ))}
              </div>
              <table className="hidden w-full text-left text-xs md:table">
                <thead>
                  <tr className="border-b border-[#E4EAE5] text-[#84918D] uppercase text-[10px]">
                    <th className="py-2.5 pr-4">Transaction ID</th>
                    <th className="py-2.5 pr-4">Member Name</th>
                    <th className="py-2.5 pr-4">Original Paid</th>
                    <th className="py-2.5 pr-4">Refund Amount</th>
                    <th className="py-2.5 pr-4">Reason</th>
                    <th className="py-2.5 pr-4">Date</th>
                    <th className="py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2EA]">
                  {refunds.map((r) => (
                    <tr key={r.id}>
                      <td className="py-3 pr-4 font-mono font-semibold">{r.receiptNo}</td>
                      <td className="py-3 pr-4 font-medium">{r.memberName}</td>
                      <td className="py-3 pr-4 font-mono tabular-nums">{formatINR(r.originalAmount)}</td>
                      <td className="py-3 pr-4 font-mono font-semibold text-[#D96C6C] tabular-nums">
                        {formatINR(r.refundAmount)}
                      </td>
                      <td className="py-3 pr-4 text-[#84918D] max-w-xs truncate">{r.reason}</td>
                      <td className="py-3 pr-4 font-mono text-[#84918D]">{formatDate(r.refundDate)}</td>
                      <td className="py-3"><StatusBadge status={r.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </CardContent>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Initiate Simulated Refund</DialogTitle>
            <DialogDescription>
              Frontend simulation only — records a refund entry and marks the transaction as Refunded.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleConfirm} className="space-y-3 text-xs">
            <div className="space-y-1">
              <Label>Select Paid Transaction</Label>
              <SelectField
                value={txnId}
                onChange={(e) => {
                  setTxnId(e.target.value);
                  const found = refundableTxns.find((t) => t.id === e.target.value);
                  if (found) setRefundAmount(found.amount);
                }}
                options={refundableTxns.map((t) => ({
                  label: `${t.receiptNo} · ${t.memberName} (${formatINR(t.amount)})`,
                  value: t.id,
                }))}
              />
            </div>
            <div className="space-y-1">
              <Label>Refund Amount (₹)</Label>
              <Input
                type="number"
                min={1}
                value={refundAmount}
                onChange={(e) => setRefundAmount(Number(e.target.value))}
                required
              />
            </div>
            <div className="space-y-1">
              <Label>Refund Reason</Label>
              <Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} required />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" variant="destructive">
                <RotateCcw className="h-3.5 w-3.5" />
                Confirm Simulated Refund
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function GstFinancialReportsView({
  payments,
  invoices,
  refunds,
}: {
  payments: PaymentTransaction[];
  invoices: Invoice[];
  refunds: RefundRecord[];
}) {
  const [period, setPeriod] = useState<"dec" | "q4" | "fy">("dec");

  const scale = period === "dec" ? 1 : period === "q4" ? 2.8 : 9.6;

  const settledPayments = useMemo(
    () => payments.filter((p) => p.status === "Paid" || p.status === "Partially Paid"),
    [payments]
  );

  const grossRevenue = Math.round(
    settledPayments.reduce((s, p) => s + (p.amountPaid ?? p.amount), 0) * scale
  );
  const gstCollected = Math.round((grossRevenue * 18) / 118);
  const taxableAmount = grossRevenue - gstCollected;
  const outstandingDues = payments
    .filter((p) => p.status === "Pending" || p.status === "Overdue" || p.status === "Partially Paid")
    .reduce((s, p) => s + Math.max(0, p.amount - (p.amountPaid ?? 0)), 0);
  const refundTotal = refunds.reduce((s, r) => s + r.refundAmount, 0);

  const methodSummary = useMemo(() => {
    const map: Record<string, { count: number; total: number }> = {};
    settledPayments.forEach((p) => {
      const cur = map[p.method] ?? { count: 0, total: 0 };
      cur.count += 1;
      cur.total += Math.round((p.amountPaid ?? p.amount) * scale);
      map[p.method] = cur;
    });
    return Object.entries(map);
  }, [settledPayments, scale]);

  const exportGstCsv = () => {
    const rows = [
      ["Metric", "Value (INR)", "Note"],
      ["Gross Revenue (Demo)", grossRevenue, period.toUpperCase()],
      ["Taxable Value (Excl. GST)", taxableAmount, "SAC 999723"],
      ["CGST @ 9%", Math.round(gstCollected / 2), "Calculated GST"],
      ["SGST @ 9%", gstCollected - Math.round(gstCollected / 2), "Calculated GST"],
      ["Outstanding Dues", outstandingDues, "Pending + Overdue"],
      ["Simulated Refunds", refundTotal, `${refunds.length} record(s)`],
    ];
    const csv = rows.map((r) => r.join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `pulsefit-gst-report-${period}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Exported GST & Financial summary CSV");
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="inline-flex items-center gap-2 rounded-lg border border-[#F2D77A] bg-[#FAF3D4] px-3 py-1.5 text-xs text-[#B45309]">
          <Info className="h-3.5 w-3.5 shrink-0" />
          <span>GST report · 18% GST shown as 9% CGST and 9% SGST</span>
        </div>
        <div className="flex items-center gap-2">
          <SelectField
            aria-label="Report period"
            value={period}
            onChange={(e) => setPeriod(e.target.value as "dec" | "q4" | "fy")}
            options={[
              { label: "December 2026", value: "dec" },
              { label: "Q4 2026 (Oct–Dec)", value: "q4" },
              { label: "FY 2026-27 YTD", value: "fy" },
            ]}
            className="w-44"
          />
          <Button variant="outline" onClick={exportGstCsv}>
            <Download className="h-4 w-4" />
            Export CSV
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard title="Monthly / Period Revenue" value={formatINR(grossRevenue)} icon={Download} accent />
        <KpiCard title="Taxable Amount" value={formatINR(taxableAmount)} subtitle="Excl. 18% GST" icon={Info} />
        <KpiCard title="Total GST Collected" value={formatINR(gstCollected)} subtitle={`CGST ${formatINR(Math.round(gstCollected / 2))} + SGST ${formatINR(gstCollected - Math.round(gstCollected / 2))}`} icon={Info} />
        <KpiCard title="Outstanding Dues" value={formatINR(outstandingDues)} deltaType="down" delta="Receivable" icon={RotateCcw} />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Invoice Summary</CardTitle>
            <CardDescription>Status count across generated GST bills</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {(["Paid", "Partially Paid", "Pending", "Overdue"] as const).map((st) => {
              const matching = invoices.filter((i) => i.status === st);
              const sum = matching.reduce((s, i) => s + i.total, 0);
              return (
                <div key={st} className="flex items-center justify-between rounded-lg border border-[#E4EAE5] p-2.5">
                  <StatusBadge status={st} />
                  <span className="text-[#84918D]">{matching.length} invoices</span>
                  <span className="font-mono font-semibold tabular-nums">{formatINR(sum)}</span>
                </div>
              );
            })}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Payment Method Summary</CardTitle>
            <CardDescription>Settlement breakdown by mode</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {methodSummary.map(([method, info]) => (
              <div key={method} className="flex items-center justify-between rounded-lg border border-[#E4EAE5] p-2.5">
                <span className="font-medium text-[#202C2B]">{method}</span>
                <span className="text-[#84918D]">{info.count} txns</span>
                <span className="font-mono font-semibold tabular-nums">{formatINR(info.total)}</span>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Dues &amp; Refund Summary</CardTitle>
            <CardDescription>Receivables &amp; simulated reversals</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            <div className="flex justify-between rounded-lg border border-[#E4EAE5] p-2.5">
              <span className="text-[#84918D]">Pending / Overdue Dues</span>
              <span className="font-mono font-bold text-[#D96C6C] tabular-nums">{formatINR(outstandingDues)}</span>
            </div>
            <div className="flex justify-between rounded-lg border border-[#E4EAE5] p-2.5">
              <span className="text-[#84918D]">Simulated Refunds ({refunds.length})</span>
              <span className="font-mono font-bold text-[#202C2B] tabular-nums">{formatINR(refundTotal)}</span>
            </div>
            <div className="flex justify-between rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-2.5">
              <span className="font-semibold text-[#202C2B]">Net Settled Revenue</span>
              <span className="font-mono font-bold text-[#27845C] tabular-nums">
                {formatINR(Math.max(0, grossRevenue - refundTotal))}
              </span>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
