"use client";

import React, { useMemo, useState } from "react";
import {
  Award,
  CalendarClock,
  Check,
  Download,
  Edit3,
  Eye,
  IndianRupee,
  Play,
  Printer,
  Wallet,
} from "lucide-react";
import { KpiCard } from "@/components/shared/kpi-card";
import { DataTable, ColumnDef } from "@/components/shared/data-table";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { PayrollEntry, Trainer } from "@/types/gym";
import { mapTrainer } from "@/lib/backend-mappers";
import { formatDate, formatINR } from "@/lib/format";
import { exportRowsToCsv } from "@/components/marketing/marketing-helpers";
import { trainersService } from "@/services/trainers.service";
import { toast } from "sonner";

export function PayrollManagementView() {
  const { activeGym, activeGymId, filterByScope, getBranchName } = useTenantContext();
  const payroll = useGymStore((s) => s.payroll);
  const processPayroll = useGymStore((s) => s.processPayroll);
  const updatePayrollEntry = useGymStore((s) => s.updatePayrollEntry);
  const generateMonthlyPayroll = useGymStore((s) => s.generateMonthlyPayroll);

  const [payslip, setPayslip] = useState<PayrollEntry | null>(null);
  const [editingEntry, setEditingEntry] = useState<PayrollEntry | null>(null);
  const [editBase, setEditBase] = useState(0);
  const [editAllowances, setEditAllowances] = useState(0);
  const [editCommission, setEditCommission] = useState(0);
  const [editDeductions, setEditDeductions] = useState(0);

  const scopedPayroll = useMemo(() => filterByScope(payroll), [filterByScope, payroll]);

  const stats = useMemo(() => {
    const totalPayroll = scopedPayroll.reduce((s, p) => s + p.netPay, 0);
    const pendingSalaries = scopedPayroll.filter((p) => p.status === "Pending").reduce((s, p) => s + p.netPay, 0);
    const paidSalaries = scopedPayroll.filter((p) => p.status === "Processed").reduce((s, p) => s + p.netPay, 0);
    const totalCommissions = scopedPayroll.reduce((s, p) => s + p.ptCommission, 0);
    const upcomingCount = scopedPayroll.filter((p) => p.status === "Pending").length;
    return { totalPayroll, pendingSalaries, paidSalaries, totalCommissions, upcomingCount };
  }, [scopedPayroll]);

  const openEdit = (entry: PayrollEntry) => {
    setEditingEntry(entry);
    setEditBase(entry.baseSalary);
    setEditAllowances(entry.allowances ?? entry.bonus ?? 0);
    setEditCommission(entry.ptCommission);
    setEditDeductions(entry.deductions);
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEntry) return;
    updatePayrollEntry(editingEntry.id, {
      baseSalary: editBase,
      allowances: editAllowances,
      ptCommission: editCommission,
      deductions: editDeductions,
    });
    toast.success(`Recalculated salary for ${editingEntry.employeeName}`);
    setEditingEntry(null);
  };

  const columns: ColumnDef<PayrollEntry>[] = [
    {
      key: "employee",
      header: "Employee",
      sortable: true,
      sortValue: (p) => p.employeeName,
      render: (p) => (
        <div>
          <p className="font-medium text-[#202C2B]">{p.employeeName}</p>
          <p className="text-xs text-[#84918D]">
            {p.employeeType} · {getBranchName(p.branchId)}
          </p>
        </div>
      ),
    },
    {
      key: "base",
      header: "Basic Salary",
      render: (p) => <span className="font-mono text-xs tabular-nums">{formatINR(p.baseSalary)}</span>,
    },
    {
      key: "allowances",
      header: "Allowances",
      render: (p) => (
        <span className="font-mono text-xs text-[#202C2B] tabular-nums">
          +{formatINR(p.allowances ?? p.bonus ?? 0)}
        </span>
      ),
    },
    {
      key: "deductions",
      header: "Deductions",
      render: (p) => (
        <span className="font-mono text-xs text-[#D96C6C] tabular-nums">-{formatINR(p.deductions)}</span>
      ),
    },
    {
      key: "comm",
      header: "Commission",
      render: (p) => (
        <span className="font-mono text-xs text-[#27845C] tabular-nums">+{formatINR(p.ptCommission)}</span>
      ),
    },
    {
      key: "net",
      header: "Net Salary",
      sortable: true,
      sortValue: (p) => p.netPay,
      render: (p) => <span className="font-semibold text-[#202C2B] tabular-nums">{formatINR(p.netPay)}</span>,
    },
    {
      key: "payDate",
      header: "Payment Date",
      render: (p) => (
        <span className="text-xs text-[#84918D]">{formatDate(p.paidDate ?? p.paymentDate ?? "2026-12-15")}</span>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (p) => <StatusBadge status={p.status} />,
    },
    {
      key: "actions",
      header: "Actions",
      className: "text-right",
      render: (p) => (
        <div className="flex items-center justify-end gap-1">
          <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setPayslip(p)} title="Salary Slip Preview">
            <Eye className="h-3.5 w-3.5" />
          </Button>
          <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => openEdit(p)} title="Edit Components">
            <Edit3 className="h-3.5 w-3.5" />
          </Button>
          {p.status === "Pending" && (
            <Button
              size="sm"
              className="h-7 px-2.5 text-xs"
              onClick={() => {
                processPayroll(p.id);
                toast.success(`Marked ${formatINR(p.netPay)} paid for ${p.employeeName} (Demo)`);
              }}
            >
              <Check className="h-3 w-3" />
              Mark Paid
            </Button>
          )}
        </div>
      ),
    },
  ];

  const handleExport = () => {
    exportRowsToCsv(
      "payroll-report-demo.csv",
      ["Employee", "Type", "Month", "Basic", "Allowances", "Commission", "Deductions", "Net Salary", "Status"],
      scopedPayroll.map((p) => [
        p.employeeName,
        p.employeeType,
        p.month,
        p.baseSalary,
        p.allowances ?? p.bonus ?? 0,
        p.ptCommission,
        p.deductions,
        p.netPay,
        p.status,
      ])
    );
    toast.success(`Exported ${scopedPayroll.length} demo payroll rows to CSV`);
  };

  const previewComputedNet = editBase + editAllowances + editCommission - editDeductions;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#A8D5C8] bg-[#E8F3EF] px-4 py-2.5 text-xs text-[#075B55]">
        <span>
          <strong>Demo Payroll Notice:</strong> Net Salary = Basic Salary + Allowances + Commission - Deductions. All figures & salary slips are simulated locally with no real bank transfers.
        </span>
        <Badge variant="warning">Demo Data</Badge>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <KpiCard title="Total Monthly Payroll" value={formatINR(stats.totalPayroll)} icon={Wallet} accent />
        <KpiCard title="Pending Salaries" value={formatINR(stats.pendingSalaries)} icon={CalendarClock} />
        <KpiCard title="Paid Salaries" value={formatINR(stats.paidSalaries)} icon={Check} />
        <KpiCard title="Total Commissions" value={formatINR(stats.totalCommissions)} icon={IndianRupee} />
        <KpiCard title="Upcoming Payouts" value={stats.upcomingCount} subtitle="Due 15 Dec 2026" icon={Play} />
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button variant="outline" onClick={handleExport}>
          <Download className="h-4 w-4" />
          Export Payroll CSV
        </Button>
        <Button
          onClick={() => {
            const added = generateMonthlyPayroll("December 2026", activeGymId);
            if (added === 0) {
              toast.info("All active staff & trainers already have December 2026 payroll entries");
            } else {
              toast.success(`Generated ${added} remaining December 2026 payroll entries (Demo)`);
            }
          }}
        >
          <Play className="h-4 w-4" />
          Generate Monthly Payroll (Demo)
        </Button>
      </div>

      <DataTable
        data={scopedPayroll}
        columns={columns}
        searchPlaceholder="Search employee or role..."
        searchPredicate={(p, q) =>
          p.employeeName.toLowerCase().includes(q) || p.employeeType.toLowerCase().includes(q)
        }
      />

      {/* Edit Salary Components Modal */}
      <Dialog open={Boolean(editingEntry)} onOpenChange={(o) => !o && setEditingEntry(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Edit Salary Components</DialogTitle>
            <DialogDescription>
              {editingEntry?.employeeName} · {editingEntry?.month}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveEdit} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Basic Salary (₹)</Label>
                <Input
                  type="number"
                  value={editBase}
                  onChange={(e) => setEditBase(Number(e.target.value) || 0)}
                />
              </div>
              <div className="space-y-1">
                <Label>Allowances (₹)</Label>
                <Input
                  type="number"
                  value={editAllowances}
                  onChange={(e) => setEditAllowances(Number(e.target.value) || 0)}
                />
              </div>
              <div className="space-y-1">
                <Label>PT Commission (₹)</Label>
                <Input
                  type="number"
                  value={editCommission}
                  onChange={(e) => setEditCommission(Number(e.target.value) || 0)}
                />
              </div>
              <div className="space-y-1">
                <Label>Deductions / TDS (₹)</Label>
                <Input
                  type="number"
                  value={editDeductions}
                  onChange={(e) => setEditDeductions(Number(e.target.value) || 0)}
                />
              </div>
            </div>
            <div className="flex items-center justify-between rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] px-3 py-2 text-xs">
              <span className="font-medium text-[#202C2B]">Auto-Calculated Net Salary</span>
              <span className="text-sm font-bold text-[#075B55] tabular-nums">
                {formatINR(previewComputedNet)}
              </span>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setEditingEntry(null)}>
                Cancel
              </Button>
              <Button type="submit">Update Salary</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Salary Slip Preview */}
      <Dialog open={Boolean(payslip)} onOpenChange={(o) => !o && setPayslip(null)}>
        <DialogContent className="max-w-md">
          {payslip && (
            <>
              <DialogHeader>
                <DialogTitle>Salary Slip Preview (Demo) — {payslip.month}</DialogTitle>
                <DialogDescription>
                  {activeGym?.legalName} · {payslip.employeeName} ({payslip.employeeType})
                </DialogDescription>
              </DialogHeader>
              <div className="rounded-xl border border-[#E4EAE5] p-4 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#84918D]">Basic Salary</span>
                  <span className="font-mono tabular-nums">{formatINR(payslip.baseSalary)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#84918D]">Allowances</span>
                  <span className="font-mono text-[#27845C] tabular-nums">
                    +{formatINR(payslip.allowances ?? payslip.bonus ?? 0)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#84918D]">PT Session Commission</span>
                  <span className="font-mono text-[#27845C] tabular-nums">+{formatINR(payslip.ptCommission)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#84918D]">TDS / PF Deductions</span>
                  <span className="font-mono text-[#D96C6C] tabular-nums">-{formatINR(payslip.deductions)}</span>
                </div>
                <div className="border-t border-[#E4EAE5] pt-2 flex justify-between text-sm font-bold">
                  <span>Net Take-Home</span>
                  <span className="tabular-nums text-[#075B55]">{formatINR(payslip.netPay)}</span>
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setPayslip(null)}>
                  Close
                </Button>
                <Button
                  onClick={() => toast.success(`Simulated payslip PDF download for ${payslip.employeeName}`)}
                >
                  <Printer className="h-4 w-4" />
                  Download Demo Slip
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function TrainerCommissionsView() {
  const { activeGymId, filterByScope, getBranchName } = useTenantContext();
  const trainers = useGymStore((s) => s.trainers);

  const [editingTrainer, setEditingTrainer] = useState<Trainer | null>(null);
  const [pctInput, setPctInput] = useState(30);
  const [isSaving, setIsSaving] = useState(false);

  const scopedTrainers = useMemo(() => filterByScope(trainers), [filterByScope, trainers]);

  const rows = useMemo(
    () =>
      scopedTrainers.map((tr) => {
        const fee = tr.sessionFeeInr ?? 800;
        const sessionRevenue = tr.monthlySessionsCompleted * fee;
        const earned = Math.round((sessionRevenue * tr.commissionPct) / 100);
        const paid = Math.min(earned, tr.paidCommissionInr ?? Math.round(earned * 0.6));
        const pending = Math.max(0, earned - paid);
        return {
          trainer: tr,
          sessionRevenue,
          earned,
          paid,
          pending,
        };
      }),
    [scopedTrainers]
  );

  const totalEarned = rows.reduce((s, r) => s + r.earned, 0);
  const totalPaid = rows.reduce((s, r) => s + r.paid, 0);
  const totalPending = rows.reduce((s, r) => s + r.pending, 0);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <KpiCard title="Total Commission Earned (Demo)" value={formatINR(totalEarned)} icon={Award} accent />
        <KpiCard title="Paid Commission" value={formatINR(totalPaid)} icon={Check} />
        <KpiCard title="Pending Commission" value={formatINR(totalPending)} icon={IndianRupee} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Trainer Commission Ledger (Demo Calculation)</CardTitle>
          <CardDescription>
            Configure PT commission percentages and view session revenue breakdown
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="divide-y divide-[#E4EAE5] md:hidden">
            {rows.map(({ trainer, sessionRevenue, earned, paid, pending }) => (
              <div key={trainer.id} className="py-3 space-y-2 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-[#202C2B]">{trainer.name}</p>
                    <p className="text-[11px] text-[#84918D]">{getBranchName(trainer.branchId)} · {trainer.monthlySessionsCompleted} sessions</p>
                  </div>
                  <Badge variant="default">{trainer.commissionPct}%</Badge>
                </div>
                <div className="grid grid-cols-3 gap-2 rounded-xl bg-[#FAFBF9] px-3 py-2 text-center text-[11px]">
                  <div><p className="text-[#84918D]">Earned</p><p className="font-semibold tabular-nums">{formatINR(earned)}</p></div>
                  <div><p className="text-[#84918D]">Paid</p><p className="font-semibold tabular-nums text-[#27845C]">{formatINR(paid)}</p></div>
                  <div><p className="text-[#84918D]">Pending</p><p className="font-semibold tabular-nums text-[#075B55]">{formatINR(pending)}</p></div>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-[#84918D]">Session Rev: {formatINR(sessionRevenue)}</span>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setEditingTrainer(trainer);
                      setPctInput(trainer.commissionPct);
                    }}
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    Set %
                  </Button>
                </div>
              </div>
            ))}
          </div>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E4EAE5] bg-[#EEF2EA] text-[11px] uppercase tracking-wider text-[#84918D]">
                <tr>
                  <th className="px-3 py-2.5">Trainer</th>
                  <th className="px-3 py-2.5">PT Sessions</th>
                  <th className="px-3 py-2.5">Session Revenue</th>
                  <th className="px-3 py-2.5">Commission %</th>
                  <th className="px-3 py-2.5">Earned</th>
                  <th className="px-3 py-2.5">Paid</th>
                  <th className="px-3 py-2.5">Pending</th>
                  <th className="px-3 py-2.5 text-right">Configure</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4EAE5]">
                {rows.map(({ trainer, sessionRevenue, earned, paid, pending }) => (
                  <tr key={trainer.id} className="hover:bg-[#EEF2EA]">
                    <td className="px-3 py-3">
                      <p className="font-medium text-[#202C2B]">{trainer.name}</p>
                      <p className="text-[11px] text-[#84918D]">{getBranchName(trainer.branchId)}</p>
                    </td>
                    <td className="px-3 py-3 font-mono tabular-nums">{trainer.monthlySessionsCompleted}</td>
                    <td className="px-3 py-3 font-mono tabular-nums">{formatINR(sessionRevenue)}</td>
                    <td className="px-3 py-3">
                      <Badge variant="default">{trainer.commissionPct}%</Badge>
                    </td>
                    <td className="px-3 py-3 font-semibold tabular-nums text-[#202C2B]">{formatINR(earned)}</td>
                    <td className="px-3 py-3 font-mono tabular-nums text-[#27845C]">{formatINR(paid)}</td>
                    <td className="px-3 py-3 font-mono tabular-nums text-[#075B55]">{formatINR(pending)}</td>
                    <td className="px-3 py-3 text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setEditingTrainer(trainer);
                          setPctInput(trainer.commissionPct);
                        }}
                      >
                        <Edit3 className="h-3 w-3" />
                        Set %
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Dialog open={Boolean(editingTrainer)} onOpenChange={(o) => !o && setEditingTrainer(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Configure Commission Rate</DialogTitle>
            <DialogDescription>{editingTrainer?.name}</DialogDescription>
          </DialogHeader>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!editingTrainer) return;
              setIsSaving(true);
              try {
                const record = await trainersService.update(editingTrainer.id, {
                  commissionPct: pctInput,
                });
                const savedTrainer = mapTrainer(record, activeGymId);
                useGymStore.setState((state) => ({
                  trainers: state.trainers.map((item) =>
                    item.id === savedTrainer.id ? savedTrainer : item
                  ),
                }));
                toast.success(`Updated commission rate to ${pctInput}% for ${editingTrainer.name}`);
                setEditingTrainer(null);
              } catch (error) {
                toast.error(error instanceof Error ? error.message : "Could not update commission rate.");
              } finally {
                setIsSaving(false);
              }
            }}
            className="space-y-3"
          >
            <div className="space-y-1">
              <Label>Commission Percentage (%)</Label>
              <Input
                type="number"
                min={5}
                max={70}
                value={pctInput}
                onChange={(e) => setPctInput(Number(e.target.value) || 0)}
              />
            </div>
            <div className="space-y-1">
              <Label>Avg PT Session Fee (Demo only)</Label>
              <p className="text-xs text-[#84918D]">
                Session fee and totals are demo calculations; only the commission rate is saved.
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setEditingTrainer(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSaving}>
                {isSaving ? "Saving..." : "Save Rate"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
