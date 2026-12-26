"use client";

import React, { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { CheckCircle2, Info } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SelectField } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { useGymStore } from "@/store/useGymStore";
import { Invoice, Member, MembershipPlan } from "@/types/gym";
import { formatINR } from "@/lib/format";
import { paymentsService } from "@/services/payments.service";
import { toast } from "sonner";

const recordPaymentSchema = z.object({
  memberId: z.string().min(1, "Select a member"),
  planName: z.string().min(2, "Select or enter service"),
  totalAmount: z.coerce.number().min(100, "Amount must be ≥ ₹100"),
  discountAmount: z.coerce.number().min(0),
  taxPct: z.coerce.number().min(0).max(28),
  method: z.enum(["UPI", "Cash", "Credit/Debit Card", "Bank Transfer", "Razorpay"]),
  date: z.string().min(4),
  referenceId: z.string().min(2, "Reference ID required"),
  notes: z.string().optional(),
});

type RecordPaymentValues = z.infer<typeof recordPaymentSchema>;

export function RecordPaymentForm({
  members,
  plans,
  invoices = [],
  onSuccess,
}: {
  members: Member[];
  plans: MembershipPlan[];
  invoices?: Invoice[];
  onSuccess?: () => void;
}) {
  const hydrateFromBackend = useGymStore((s) => s.hydrateFromBackend);
  const [isPartial, setIsPartial] = useState(false);
  const [partialPaid, setPartialPaid] = useState(2000);
  const [isSaving, setIsSaving] = useState(false);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState("");

  const {
    register,
    handleSubmit,
    control,
    setValue,
    reset,
    formState: { errors },
  } = useForm<RecordPaymentValues>({
    resolver: zodResolver(recordPaymentSchema) as never,
    defaultValues: {
      memberId: members[0]?.id ?? "",
      planName: plans[1]?.name ?? "Quarterly Pro",
      totalAmount: plans[1]?.priceInr ?? 2700,
      discountAmount: 0,
      taxPct: 18,
      method: "UPI",
      date: new Date().toISOString().slice(0, 10),
      referenceId: "UPI/7823104912",
      notes: "",
    },
  });

  const selectedMemberId = useWatch({ control, name: "memberId" });
  const totalAmount = Number(useWatch({ control, name: "totalAmount" }) || 0);
  const discountAmount = Number(useWatch({ control, name: "discountAmount" }) || 0);
  const taxPct = Number(useWatch({ control, name: "taxPct" }) || 0);
  const selectedMethod = useWatch({ control, name: "method" });

  const memberOpenInvoices = React.useMemo(
    () =>
      invoices.filter(
        (inv) =>
          inv.memberId === selectedMemberId &&
          inv.status !== "Paid" &&
          (inv.balanceDue ?? Math.max(0, inv.total - (inv.amountPaid ?? 0))) > 0
      ),
    [invoices, selectedMemberId]
  );

  React.useEffect(() => {
    if (memberOpenInvoices.length > 0) {
      const firstInv = memberOpenInvoices[0]!;
      const bal = firstInv.balanceDue ?? Math.max(0, firstInv.total - (firstInv.amountPaid ?? 0));
      setSelectedInvoiceId(firstInv.id);
      setValue("totalAmount", bal);
      setValue("taxPct", 0);
      setValue("discountAmount", 0);
    } else {
      setSelectedInvoiceId("");
    }
  }, [memberOpenInvoices, setValue]);

  const afterDiscount = Math.max(0, totalAmount - discountAmount);
  const taxComponent = Math.round((afterDiscount * taxPct) / (100 + taxPct));
  const finalAmount = afterDiscount;

  const onSubmit = async (values: RecordPaymentValues) => {
    const member = members.find((item) => item.id === values.memberId);
    if (!member) {
      toast.error("Select a valid member before recording payment.");
      return;
    }
    const amountPaid = isPartial ? partialPaid : finalAmount;
    if (amountPaid <= 0 || amountPaid > finalAmount) {
      toast.error("Enter a valid payment amount no greater than the payable total.");
      return;
    }

    const methodMap = {
      UPI: "UPI",
      Cash: "CASH",
      "Credit/Debit Card": "CARD",
      "Bank Transfer": "BANK_TRANSFER",
      Razorpay: "RAZORPAY",
    } as const;
    const status = values.method === "Razorpay" ? "PENDING" : "SUCCESS";

    setIsSaving(true);
    try {
      await paymentsService.createPayment({
        memberId: member.id,
        branchId: member.branchId,
        ...(selectedInvoiceId ? { invoiceId: selectedInvoiceId } : {}),
        membershipId:
          member.membershipHistory.find((record) => record.status === "Active")?.id ?? null,
        amountInr: amountPaid,
        method: methodMap[values.method],
        status,
        ...(status === "SUCCESS" ? { paidAt: values.date } : {}),
        referenceId: values.referenceId,
        notes: values.notes,
        idempotencyKey: `manual-payment-${crypto.randomUUID()}`,
      });
      await hydrateFromBackend();
      if (status === "PENDING") {
        toast.info("Payment recorded as pending; no live Razorpay transaction was made.");
      } else {
        toast.success(`Payment of ${formatINR(amountPaid)} recorded.`);
      }
      reset();
      onSuccess?.();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not record payment.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <Card className="lg:col-span-8">
        <CardHeader className="border-b border-[#E4EAE5] pb-3">
          <CardTitle>Record New Payment</CardTitle>
          <CardDescription>
            Save a collected amount to the member record. Invoice balances update through invoice collection.
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-4">
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 text-xs">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Select Existing Member *</Label>
                <SelectField
                  {...register("memberId")}
                  options={members.map((m) => ({
                    label: `${m.fullName} (${m.memberCode})`,
                    value: m.id,
                  }))}
                />
              </div>

              {memberOpenInvoices.length > 0 && (
                <div className="space-y-1.5">
                  <Label>Settle Open Invoice</Label>
                  <SelectField
                    value={selectedInvoiceId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setSelectedInvoiceId(nextId);
                      const inv = memberOpenInvoices.find((item) => item.id === nextId);
                      if (inv) {
                        const bal = inv.balanceDue ?? Math.max(0, inv.total - (inv.amountPaid ?? 0));
                        setValue("totalAmount", bal);
                        setValue("discountAmount", 0);
                        setValue("taxPct", 0);
                      }
                    }}
                    options={[
                      ...memberOpenInvoices.map((inv) => {
                        const bal = inv.balanceDue ?? Math.max(0, inv.total - (inv.amountPaid ?? 0));
                        return {
                          label: `${inv.invoiceNo} — Due ${formatINR(bal)}`,
                          value: inv.id,
                        };
                      }),
                      { label: "Standalone payment (no invoice link)", value: "" },
                    ]}
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <Label>Membership / Service *</Label>
                <SelectField
                  {...register("planName")}
                  onChange={(e) => {
                    setValue("planName", e.target.value);
                    const found = plans.find((p) => p.name === e.target.value);
                    if (found) setValue("totalAmount", found.priceInr);
                  }}
                  options={[
                    ...plans.map((p) => ({ label: `${p.name} (${formatINR(p.priceInr)})`, value: p.name })),
                    { label: "Personal Training 12 Sessions", value: "Personal Training 12 Sessions" },
                    { label: "InBody & Diet Consultation", value: "InBody & Diet Consultation" },
                    { label: "Supplement / Merchandise", value: "Supplement / Merchandise" },
                  ]}
                />
              </div>

              <div className="space-y-1.5">
                <Label>Total Amount (₹) *</Label>
                <Input type="number" min={100} {...register("totalAmount")} />
                {errors.totalAmount && <p className="text-xs text-[#D96C6C]">{errors.totalAmount.message}</p>}
              </div>

              <div className="space-y-1.5">
                <Label>Discount (₹)</Label>
                <Input type="number" min={0} {...register("discountAmount")} />
              </div>

              <div className="space-y-1.5">
                <Label>Tax / GST (%)</Label>
                <Input type="number" min={0} max={28} {...register("taxPct")} />
              </div>

              <div className="space-y-1.5">
                <Label>Payment Method *</Label>
                <SelectField
                  {...register("method")}
                  options={[
                    { label: "UPI (GPay / PhonePe)", value: "UPI" },
                    { label: "Cash", value: "Cash" },
                    { label: "Credit / Debit Card", value: "Credit/Debit Card" },
                    { label: "Bank Transfer (NEFT/IMPS)", value: "Bank Transfer" },
                    { label: "Razorpay (Simulated Only)", value: "Razorpay" },
                  ]}
                />
              </div>

              <div className="space-y-1.5">
                <Label>Payment Date *</Label>
                <Input type="date" {...register("date")} />
              </div>

              <div className="space-y-1.5">
                <Label>Transaction Reference ID *</Label>
                <Input {...register("referenceId")} placeholder="UPI/434512908812" className="font-mono" />
                {errors.referenceId && <p className="text-xs text-[#D96C6C]">{errors.referenceId.message}</p>}
              </div>
            </div>

            {selectedMethod === "Razorpay" && (
              <div className="flex items-center gap-2 rounded-lg border border-[#CFE0EC] bg-[#EBF3F8] p-3 text-xs text-[#4D7FA4]">
                <Info className="h-4 w-4 shrink-0" />
                <span>Razorpay is displayed as a simulated local payment option only — no live gateway call is made.</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-3">
              <div>
                <p className="font-semibold text-[#202C2B]">Record a partial collection?</p>
                <p className="text-[#84918D]">This records only today&apos;s collection; it does not create an invoice balance.</p>
              </div>
              <Switch checked={isPartial} onCheckedChange={setIsPartial} />
            </div>

            {isPartial && (
              <div className="space-y-1.5">
                <Label>Amount Paid Today (₹)</Label>
                <Input
                  type="number"
                  min={100}
                  max={finalAmount}
                  value={partialPaid}
                  onChange={(e) => setPartialPaid(Number(e.target.value))}
                />
              </div>
            )}

            <div className="space-y-1.5">
              <Label>Payment Notes</Label>
              <Textarea {...register("notes")} rows={2} placeholder="Receipt remarks, corporate ref, etc." />
            </div>

            <div className="flex justify-end">
              <Button type="submit" disabled={isSaving}>
                <CheckCircle2 className="h-4 w-4" />
                {isSaving ? "Saving..." : "Record Payment"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Live Payable Summary */}
      <Card className="lg:col-span-4 h-fit border-[#A8D5C8] bg-[#FFFFFF]">
        <CardHeader>
          <CardTitle>Payable Breakdown</CardTitle>
          <CardDescription>Auto-calculated INR &amp; GST summary</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-xs">
          <div className="rounded-xl border border-[#E4EAE5] bg-white p-4 space-y-2">
            <div className="flex justify-between text-[#84918D]">
              <span>Gross Amount</span>
              <span className="font-mono tabular-nums">{formatINR(totalAmount)}</span>
            </div>
            <div className="flex justify-between text-[#27845C]">
              <span>Discount</span>
              <span className="font-mono tabular-nums">-{formatINR(discountAmount)}</span>
            </div>
            <div className="flex justify-between text-[#84918D]">
              <span>Included GST ({taxPct}%)</span>
              <span className="font-mono tabular-nums">{formatINR(taxComponent)}</span>
            </div>
            <div className="border-t border-[#E4EAE5] pt-2 flex justify-between text-sm font-bold text-[#202C2B]">
              <span>Final Payable</span>
              <span className="text-[#075B55] tabular-nums">{formatINR(finalAmount)}</span>
            </div>
            {isPartial && (
              <>
                <div className="flex justify-between text-[#27845C] pt-1">
                  <span>Paying Now</span>
                  <span className="font-mono font-semibold tabular-nums">{formatINR(partialPaid)}</span>
                </div>
                <div className="flex justify-between text-[#D96C6C]">
                  <span>Remaining (not invoiced)</span>
                  <span className="font-mono font-semibold tabular-nums">
                    {formatINR(Math.max(0, finalAmount - partialPaid))}
                  </span>
                </div>
              </>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
