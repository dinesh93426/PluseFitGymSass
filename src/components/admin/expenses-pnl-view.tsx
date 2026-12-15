"use client";

import React, { useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Download,
  FileUp,
  IndianRupee,
  Pencil,
  Plus,
  Receipt,
  Trash2,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { useTenantContext } from "@/hooks/useFilteredData";
import { useGymStore } from "@/store/useGymStore";
import { mapExpense } from "@/lib/backend-mappers";
import { expensesService } from "@/services/expenses.service";
import { Expense, ExpenseCategory } from "@/types/gym";
import { KpiCard } from "@/components/shared/kpi-card";
import { ChartCard } from "@/components/shared/chart-card";
import { DataTable, ColumnDef } from "@/components/shared/data-table";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { SelectField } from "@/components/ui/select";
import { formatDate, formatINR } from "@/lib/format";
import { exportRowsToCsv } from "@/components/marketing/marketing-helpers";
import { toast } from "sonner";

const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  "Rent",
  "Electricity",
  "Water",
  "Equipment",
  "Staff Salary",
  "Marketing",
  "Maintenance",
  "Internet",
  "Cleaning",
  "Other",
  "Equipment EMI",
  "Utilities",
  "Housekeeping",
  "Software",
];

const expenseSchema = z.object({
  title: z.string().min(3, "Description / title is required"),
  category: z.enum([
    "Rent",
    "Electricity",
    "Water",
    "Equipment",
    "Staff Salary",
    "Marketing",
    "Maintenance",
    "Internet",
    "Cleaning",
    "Other",
    "Equipment EMI",
    "Utilities",
    "Housekeeping",
    "Software",
  ]),
  vendor: z.string().min(2, "Vendor name required"),
  branchId: z.string().min(1, "Select branch"),
  amount: z.coerce.number().min(10, "Amount must be > ₹10"),
  date: z.string().min(4, "Date required"),
  paymentMode: z.enum(["Bank Transfer", "UPI", "Corporate Card", "Cash"]),
  status: z.enum(["Paid", "Scheduled"]),
  notes: z.string().optional(),
  receiptFileName: z.string().optional(),
});

type ExpenseFormValues = z.infer<typeof expenseSchema>;

function ExpenseFormDialog({
  open,
  onOpenChange,
  initial,
  branches,
  onSave,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  initial: Expense | null;
  branches: { id: string; name: string }[];
  onSave: (values: ExpenseFormValues) => void;
}) {
  const [receiptName, setReceiptName] = useState(initial?.receiptFileName ?? "");

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<ExpenseFormValues>({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    resolver: zodResolver(expenseSchema) as any,
    defaultValues: initial
      ? {
          title: initial.title,
          category: initial.category,
          vendor: initial.vendor,
          branchId: initial.branchId,
          amount: initial.amount,
          date: initial.date,
          paymentMode: initial.paymentMode,
          status: initial.status,
          notes: initial.notes ?? "",
          receiptFileName: initial.receiptFileName ?? "",
        }
      : {
          title: "",
          category: "Electricity",
          vendor: "",
          branchId: branches[0]?.id ?? "",
          amount: 0,
          date: new Date().toISOString().slice(0, 10),
          paymentMode: "UPI",
          status: "Paid",
          notes: "",
          receiptFileName: "",
        },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle>{initial ? "Edit Expense Entry" : "Record Business Expense"}</DialogTitle>
          <DialogDescription>
            Record and manage operating expenses for this workspace.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSave)} className="space-y-4">
          <div className="space-y-1.5">
            <Label>Expense Title / Description *</Label>
            <Input placeholder="e.g., BESCOM Commercial Power Bill (Dec)" {...register("title")} />
            {errors.title && <p className="text-xs text-[#D96C6C]">{errors.title.message}</p>}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Category</Label>
              <SelectField
                {...register("category")}
                options={EXPENSE_CATEGORIES.map((c) => ({ label: c, value: c }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Assigned Branch</Label>
              <SelectField
                {...register("branchId")}
                options={branches.map((b) => ({ label: b.name, value: b.id }))}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label>Vendor / Payee *</Label>
              <Input placeholder="e.g., BESCOM / Prestige" {...register("vendor")} />
              {errors.vendor && <p className="text-xs text-[#D96C6C]">{errors.vendor.message}</p>}
            </div>
            <div className="space-y-1.5">
              <Label>Amount (₹) *</Label>
              <Input type="number" {...register("amount")} />
              {errors.amount && <p className="text-xs text-[#D96C6C]">{errors.amount.message}</p>}
            </div>
            <div className="space-y-1.5">
              <Label>Expense Date *</Label>
              <Input type="date" {...register("date")} />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Payment Method</Label>
              <SelectField
                {...register("paymentMode")}
                options={[
                  { label: "Bank Transfer", value: "Bank Transfer" },
                  { label: "UPI", value: "UPI" },
                  { label: "Corporate Card", value: "Corporate Card" },
                  { label: "Cash", value: "Cash" },
                ]}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Status</Label>
              <SelectField
                {...register("status")}
                options={[
                  { label: "Paid", value: "Paid" },
                  { label: "Scheduled", value: "Scheduled" },
                ]}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Receipt Attachment (Placeholder)</Label>
              <label className="flex h-9 cursor-pointer items-center gap-2 rounded-md border border-dashed border-[#D6E1DA] bg-[#EEF2EA] px-3 text-xs text-[#84918D] hover:bg-[#EEF2EA]">
                <FileUp className="h-3.5 w-3.5 text-[#075B55]" />
                <span className="truncate">{receiptName || "Attach PDF / JPG receipt"}</span>
                <input
                  type="file"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      setReceiptName(file.name);
                      setValue("receiptFileName", file.name);
                    }
                  }}
                />
              </label>
            </div>
            <div className="space-y-1.5">
              <Label>Notes (Optional)</Label>
              <Input placeholder="GST input credit or invoice #..." {...register("notes")} />
            </div>
          </div>

          <div className="mt-4 flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" className="bg-[#075B55] text-white hover:bg-[#064943]">
              {initial ? "Save Changes" : "Save Expense"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ExpensesPnlView() {
  const { activeGymId, activeBranchId, gymBranches } = useTenantContext();
  const allExpenses = useGymStore((s) => s.expenses);
  const allPayments = useGymStore((s) => s.payments);
  const addExpense = useGymStore((s) => s.addExpense);
  const updateExpense = useGymStore((s) => s.updateExpense);
  const deleteExpense = useGymStore((s) => s.deleteExpense);

  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Expense | null>(null);

  const scopedExpenses = useMemo(
    () =>
      allExpenses.filter(
        (e) =>
          e.gymId === activeGymId &&
          (activeBranchId === "all" || e.branchId === activeBranchId) &&
          (categoryFilter === "all" || e.category === categoryFilter)
      ),
    [allExpenses, activeGymId, activeBranchId, categoryFilter]
  );

  const scopedRevenue = useMemo(
    () =>
      allPayments
        .filter(
          (p) =>
            p.gymId === activeGymId &&
            (activeBranchId === "all" || p.branchId === activeBranchId) &&
            (p.status === "Paid" || p.status === "Partially Paid")
        )
        .reduce((sum, p) => sum + p.amount, 0),
    [allPayments, activeGymId, activeBranchId]
  );

  const totalExpenses = scopedExpenses.reduce((s, e) => s + e.amount, 0);
  const paidExpenses = scopedExpenses.filter((e) => e.status === "Paid").reduce((s, e) => s + e.amount, 0);
  const netProfit = scopedRevenue - totalExpenses;

  const byCategory = useMemo(() => {
    const map = new Map<string, number>();
    scopedExpenses.forEach((e) => map.set(e.category, (map.get(e.category) ?? 0) + e.amount));
    return Array.from(map.entries())
      .map(([category, amount]) => ({ category, amount }))
      .sort((a, b) => b.amount - a.amount);
  }, [scopedExpenses]);

  const highestCategory = byCategory[0];

  const monthlyTrend = useMemo(() => {
    const now = new Date();
    const currentMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    return Array.from({ length: 6 }, (_, index) => {
      const month = new Date(currentMonth);
      month.setUTCMonth(month.getUTCMonth() - 5 + index);
      const monthKey = month.toISOString().slice(0, 7);
      const revenue = allPayments
        .filter(
          (payment) =>
            payment.gymId === activeGymId &&
            (activeBranchId === "all" || payment.branchId === activeBranchId) &&
            (payment.status === "Paid" || payment.status === "Partially Paid") &&
            payment.date.slice(0, 7) === monthKey
        )
        .reduce((sum, payment) => sum + (payment.amountPaid ?? payment.amount), 0);
      const expenses = scopedExpenses
        .filter((expense) => expense.date.slice(0, 7) === monthKey)
        .reduce((sum, expense) => sum + expense.amount, 0);

      return {
        month: new Intl.DateTimeFormat("en", { month: "short", timeZone: "UTC" }).format(month),
        expenses,
        revenue,
      };
    });
  }, [allPayments, activeGymId, activeBranchId, scopedExpenses]);

  const columns: ColumnDef<Expense>[] = [
    {
      key: "title",
      header: "Expense & Vendor",
      sortable: true,
      sortValue: (e) => e.title,
      render: (e) => (
        <div>
          <p className="font-medium text-[#202C2B]">{e.title}</p>
          <p className="text-xs text-[#84918D]">
            {e.vendor}
            {e.receiptFileName ? ` · Receipt: ${e.receiptFileName}` : ""}
          </p>
        </div>
      ),
    },
    {
      key: "category",
      header: "Category",
      render: (e) => <Badge variant="neutral">{e.category}</Badge>,
    },
    {
      key: "branch",
      header: "Branch",
      render: (e) => (
        <span className="text-xs text-[#84918D]">
          {gymBranches.find((b) => b.id === e.branchId)?.name ?? e.branchId}
        </span>
      ),
    },
    {
      key: "date",
      header: "Date",
      sortable: true,
      sortValue: (e) => e.date,
      render: (e) => <span className="text-xs text-[#84918D]">{formatDate(e.date)}</span>,
    },
    {
      key: "mode",
      header: "Mode",
      render: (e) => <span className="text-xs text-[#84918D]">{e.paymentMode}</span>,
    },
    {
      key: "amount",
      header: "Amount",
      sortable: true,
      sortValue: (e) => e.amount,
      render: (e) => <span className="font-semibold text-[#202C2B]">{formatINR(e.amount)}</span>,
    },
    {
      key: "status",
      header: "Status",
      render: (e) => <StatusBadge status={e.status} />,
    },
    {
      key: "actions",
      header: "Actions",
      className: "text-right",
      render: (e) => (
        <div className="flex items-center justify-end gap-1">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => {
              setEditing(e);
              setDialogOpen(true);
            }}
            aria-label="Edit expense"
          >
            <Pencil className="h-4 w-4 text-[#84918D]" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setDeleteTarget(e)}
            aria-label="Delete expense"
          >
            <Trash2 className="h-4 w-4 text-[#D96C6C]" />
          </Button>
        </div>
      ),
    },
  ];

  const handleSave = async (values: ExpenseFormValues) => {
    try {
      if (editing) {
        const updated = await expensesService.update(editing.id, values);
        updateExpense(editing.id, mapExpense(updated, activeGymId));
        toast.success(`Updated expense "${values.title}"`);
      } else {
        const created = await expensesService.create(values);
        addExpense(mapExpense(created, activeGymId));
        toast.success(`Recorded expense "${values.title}" (${formatINR(values.amount)})`);
      }
      setDialogOpen(false);
      setEditing(null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save expense.");
    }
  };

  return (
    <div className="space-y-6">
      {/* Profit & Loss Summary Strip */}
      <Card className="border-[#E4EAE5] bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EEF2EA] pb-3 mb-3">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-[#202C2B]">Profit & Loss Summary</h3>
            <Badge variant="default">
              Recorded data
            </Badge>
          </div>
          <span className="text-xs text-[#84918D]">Formula: Total Revenue − Total Expenses = Net Profit</span>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-lg bg-[#EEF2EA] p-3">
            <p className="text-xs text-[#84918D]">Total Collected Revenue</p>
            <p className="mt-1 text-xl font-bold text-[#202C2B]">{formatINR(scopedRevenue)}</p>
          </div>
          <div className="rounded-lg bg-[#EEF2EA] p-3">
            <p className="text-xs text-[#84918D]">Total Operating Expenses</p>
            <p className="mt-1 text-xl font-bold text-[#D96C6C]">− {formatINR(totalExpenses)}</p>
          </div>
          <div className="rounded-lg bg-[#E8F3EF] border border-[#075B55]/25 p-3">
            <p className="text-xs text-[#84918D]">Net Profit</p>
            <p className={`mt-1 text-xl font-bold ${netProfit >= 0 ? "text-[#27845C]" : "text-[#D96C6C]"}`}>
              {formatINR(netProfit)}
            </p>
          </div>
        </div>
      </Card>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          title="Total Expenses"
          value={formatINR(totalExpenses)}
          subtitle={`${scopedExpenses.length} recorded entries`}
          icon={Receipt}
        />
        <KpiCard
          title="Paid Outflows"
          value={formatINR(paidExpenses)}
          subtitle="Cleared via bank / UPI / card"
          icon={IndianRupee}
        />
        <KpiCard
          title="Highest Category"
          value={highestCategory?.category ?? "—"}
          subtitle={highestCategory ? formatINR(highestCategory.amount) : "No data"}
          icon={TrendingDown}
        />
        <KpiCard
          title="Net Operating Margin"
          value={scopedRevenue > 0 ? `${Math.round((netProfit / scopedRevenue) * 100)}%` : "0%"}
          delta={netProfit >= 0 ? "Surplus" : "Deficit"}
          deltaType={netProfit >= 0 ? "up" : "down"}
          subtitle="Based on recorded payments and expenses"
          icon={TrendingUp}
        />
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ChartCard title="Expense Breakdown by Category" description="Current branch & category scope (INR)">
          <div className="h-[260px] w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={byCategory}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E4EAE5" vertical={false} />
                <XAxis dataKey="category" tick={{ fontSize: 11, fill: "#84918D" }} />
                <YAxis tickFormatter={(v) => `₹${Math.round(v / 1000)}k`} tick={{ fontSize: 11 }} />
                <Tooltip formatter={(value) => formatINR(Number(value ?? 0))} />
                <Bar dataKey="amount" name="Expense" fill="#075B55" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        <ChartCard title="Monthly Expense vs Revenue Trend" description="Recorded payments and expenses over the past 6 months">
          <div className="h-[260px] w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={monthlyTrend}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E4EAE5" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 12, fill: "#84918D" }} />
                <YAxis tickFormatter={(v) => `₹${Math.round(v / 1000)}k`} tick={{ fontSize: 11 }} />
                <Tooltip formatter={(value) => formatINR(Number(value ?? 0))} />
                <Area type="monotone" dataKey="revenue" name="Revenue" stroke="#27845C" fill="#27845C" fillOpacity={0.12} />
                <Area type="monotone" dataKey="expenses" name="Expenses" stroke="#075B55" fill="#075B55" fillOpacity={0.16} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
      </div>

      {/* Expense Table */}
      <DataTable
        data={scopedExpenses}
        columns={columns}
        searchPlaceholder="Search expenses by title, vendor, or receipt..."
        searchPredicate={(e, q) => `${e.title} ${e.vendor} ${e.category}`.toLowerCase().includes(q)}
        toolbar={
          <div className="flex flex-wrap items-center gap-2">
            <SelectField
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-[170px]"
              options={[
                { label: "All Categories", value: "all" },
                ...EXPENSE_CATEGORIES.map((c) => ({ label: c, value: c })),
              ]}
            />
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                exportRowsToCsv(
                  "pulsefit-expenses.csv",
                  ["Title", "Category", "Vendor", "Branch", "Amount", "Date", "Mode", "Status"],
                  scopedExpenses.map((e) => [
                    e.title,
                    e.category,
                    e.vendor,
                    gymBranches.find((b) => b.id === e.branchId)?.name ?? e.branchId,
                    e.amount,
                    e.date,
                    e.paymentMode,
                    e.status,
                  ])
                );
                toast.success("Expenses exported to CSV.");
              }}
            >
              <Download className="mr-1.5 h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button
              size="sm"
              className="bg-[#075B55] text-white hover:bg-[#064943]"
              onClick={() => {
                setEditing(null);
                setDialogOpen(true);
              }}
            >
              <Plus className="mr-1.5 h-3.5 w-3.5" />
              Add Expense
            </Button>
          </div>
        }
      />

      <ExpenseFormDialog
        key={editing?.id ?? (dialogOpen ? "new" : "closed")}
        open={dialogOpen}
        onOpenChange={(o) => {
          setDialogOpen(o);
          if (!o) setEditing(null);
        }}
        initial={editing}
        branches={gymBranches}
        onSave={handleSave}
      />

      <Dialog open={Boolean(deleteTarget)} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <DialogContent className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle>Delete Expense Entry?</DialogTitle>
            <DialogDescription>
              This permanently removes <strong>{deleteTarget?.title}</strong> ({deleteTarget ? formatINR(deleteTarget.amount) : ""}) from workspace records.
            </DialogDescription>
          </DialogHeader>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>Cancel</Button>
            <Button
              variant="destructive"
              onClick={async () => {
                if (!deleteTarget) return;
                try {
                  await expensesService.delete(deleteTarget.id);
                  deleteExpense(deleteTarget.id);
                  toast.success("Expense removed.");
                  setDeleteTarget(null);
                } catch (error) {
                  toast.error(error instanceof Error ? error.message : "Could not delete expense.");
                }
              }}
            >
              Delete
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
