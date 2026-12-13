"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, Eye, ShieldCheck, UserPlus, Zap } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { KpiCard } from "@/components/shared/kpi-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { RevenueLeakageItem } from "@/types/gym";
import { formatINR } from "@/lib/format";
import { toast } from "sonner";

export default function RevenueLeakagePage() {
  const { filterByScope, getBranchName } = useTenantContext();
  const leakageItems = useGymStore((s) => s.leakageItems);
  const staff = useGymStore((s) => s.staff);
  const resolveLeakageItem = useGymStore((s) => s.resolveLeakageItem);
  const assignLeakageStaff = useGymStore((s) => s.assignLeakageStaff);

  const [statusFilter, setStatusFilter] = useState("All");
  const [detailItem, setDetailItem] = useState<RevenueLeakageItem | null>(null);
  const [assignItem, setAssignItem] = useState<RevenueLeakageItem | null>(null);
  const [selectedStaffName, setSelectedStaffName] = useState(staff[0]?.name ?? "Rohan Deshmukh");

  const scoped = useMemo(() => filterByScope(leakageItems), [filterByScope, leakageItems]);
  const visible = useMemo(
    () => scoped.filter((i) => statusFilter === "All" || i.status === statusFilter),
    [scoped, statusFilter]
  );

  const openItems = scoped.filter((i) => i.status === "Open");
  const recoveredItems = scoped.filter((i) => i.status === "Recovered");
  const openLoss = openItems.reduce((s, i) => s + i.estimatedLossInr, 0);
  const recoveredGain = recoveredItems.reduce((s, i) => s + i.estimatedLossInr, 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Revenue Leakage Detection"
        description="Automated demo audit flagging unpaid check-ins, unbilled PT, overdue invoices, unusual refunds, and excess discounts."
        actions={
          <div className="w-40">
            <SelectField
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              options={[
                { label: "All Alerts", value: "All" },
                { label: "Open", value: "Open" },
                { label: "Recovered", value: "Recovered" },
                { label: "Dismissed", value: "Dismissed" },
              ]}
            />
          </div>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#A8D5C8] bg-[#E8F3EF] px-4 py-2.5 text-xs text-[#075B55]">
        <span>
          <strong>Audit Safety Rule:</strong> Resolving or dismissing alerts updates audit workflow status only — financial ledger balances are never altered automatically.
        </span>
        <Badge variant="warning">Simulated Audit Data</Badge>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <KpiCard title="Open Leakage Detected" value={formatINR(openLoss)} delta={`${openItems.length} open flags`} deltaType="down" icon={AlertTriangle} accent />
        <KpiCard title="Marked Resolved" value={formatINR(recoveredGain)} delta={`${recoveredItems.length} resolved`} icon={CheckCircle2} />
        <KpiCard title="Audit Rules Active" value="7 Checks" subtitle="Gate, PT, POS, Discounts, Refunds" icon={ShieldCheck} />
      </div>

      <div className="space-y-3">
        {visible.map((item) => (
          <Card key={item.id} className="p-4">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="default">{item.type}</Badge>
                  <StatusBadge status={item.severity} />
                  <StatusBadge status={item.status} />
                  <span className="text-xs text-[#84918D]">
                    {getBranchName(item.branchId)} · {item.detectedAt}
                  </span>
                  {item.assignedTo ? (
                    <Badge variant="neutral">Assigned: {item.assignedTo}</Badge>
                  ) : null}
                </div>
                <p className="text-sm font-semibold text-[#202C2B]">
                  <Link href={`/members/${item.memberId}`} className="hover:text-[#075B55]">
                    {item.memberName}
                  </Link>{" "}
                  — <span className="text-[#D96C6C] tabular-nums">{formatINR(item.estimatedLossInr)}</span> est. impact
                </p>
                <p className="text-xs text-[#84918D]">{item.description}</p>
                <p className="text-xs font-medium text-[#202C2B]">
                  <Zap className="mr-1 inline h-3.5 w-3.5 text-[#075B55]" />
                  Recommended Resolution: {item.recommendedAction}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Button size="sm" variant="outline" onClick={() => setDetailItem(item)}>
                  <Eye className="h-3.5 w-3.5" />
                  Details
                </Button>
                {item.status === "Open" && (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setSelectedStaffName(staff[0]?.name ?? "Rohan Deshmukh");
                        setAssignItem(item);
                      }}
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      Assign Staff
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => {
                        resolveLeakageItem(item.id, "Recovered");
                        toast.success(`Marked "${item.type}" for ${item.memberName} resolved`);
                      }}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Mark Resolved
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        resolveLeakageItem(item.id, "Dismissed");
                        toast.info("Leakage alert dismissed");
                      }}
                    >
                      Dismiss
                    </Button>
                  </>
                )}
              </div>
            </div>
          </Card>
        ))}
      </div>

      {/* Details Modal */}
      <Dialog open={Boolean(detailItem)} onOpenChange={(o) => !o && setDetailItem(null)}>
        <DialogContent className="max-w-md">
          {detailItem && (
            <>
              <DialogHeader>
                <DialogTitle>{detailItem.type} — Audit Details</DialogTitle>
                <DialogDescription>
                  {detailItem.memberName} · {getBranchName(detailItem.branchId)}
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3 text-xs">
                <div className="rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-3 space-y-1">
                  <p>
                    <strong>Detected At:</strong> {detailItem.detectedAt}
                  </p>
                  <p>
                    <strong>Estimated Financial Impact:</strong>{" "}
                    <span className="font-bold text-[#D96C6C]">{formatINR(detailItem.estimatedLossInr)}</span>
                  </p>
                  <p>
                    <strong>Priority:</strong> {detailItem.severity}
                  </p>
                </div>
                <p className="text-[#202C2B]">{detailItem.description}</p>
                <p className="rounded-lg bg-[#E8F3EF] p-3 text-[#075B55]">
                  <strong>Recommended Action:</strong> {detailItem.recommendedAction}
                </p>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Assign Staff Modal */}
      <Dialog open={Boolean(assignItem)} onOpenChange={(o) => !o && setAssignItem(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Assign Leakage Investigation</DialogTitle>
            <DialogDescription>
              {assignItem?.type} · {assignItem?.memberName}
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!assignItem) return;
              assignLeakageStaff(assignItem.id, selectedStaffName);
              toast.success(`Assigned alert to ${selectedStaffName}`);
              setAssignItem(null);
            }}
            className="space-y-3"
          >
            <SelectField
              value={selectedStaffName}
              onChange={(e) => setSelectedStaffName(e.target.value)}
              options={staff.map((s) => ({ label: `${s.name} (${s.role})`, value: s.name }))}
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setAssignItem(null)}>
                Cancel
              </Button>
              <Button type="submit">Assign</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
