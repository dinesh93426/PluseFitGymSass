"use client";

import React, { useMemo, useState } from "react";
import { Download, FileSpreadsheet, History } from "lucide-react";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { SelectField } from "@/components/ui/select";
import { exportRowsToCsv } from "@/components/marketing/marketing-helpers";
import { toast } from "sonner";

type ExportCategoryKey =
  | "Members"
  | "Memberships"
  | "Payments"
  | "Invoices"
  | "Attendance"
  | "Leads"
  | "Staff"
  | "Expenses"
  | "Inventory";

const EXPORT_CATEGORIES: { key: ExportCategoryKey; label: string; description: string }[] = [
  { key: "Members", label: "Members Directory", description: "Profiles, plans, status, contact numbers & join dates" },
  { key: "Memberships", label: "Memberships & Plans", description: "Subscription tiers, prices, validity & active counts" },
  { key: "Payments", label: "Payments & Receipts", description: "Transactions, payment modes, GST & collected INR" },
  { key: "Invoices", label: "GST Invoices", description: "CGST/SGST tax invoices, due balances & statuses" },
  { key: "Attendance", label: "Attendance Logs", description: "Check-in timestamps, methods, gates & verification" },
  { key: "Leads", label: "CRM Leads", description: "Enquiries, stages, sources & assigned sales staff" },
  { key: "Staff", label: "Staff & Trainers", description: "Employee IDs, designations, branches & base salaries" },
  { key: "Expenses", label: "Business Expenses", description: "Rent, utilities, equipment & vendor payouts" },
  { key: "Inventory", label: "Inventory Stock", description: "SKUs, stock counts, reorder levels & valuation" },
];

export function DataExportCenter() {
  const { activeGymId, gymBranches } = useTenantContext();
  const [category, setCategory] = useState<ExportCategoryKey>("Members");
  const [branchScope, setBranchScope] = useState<string>("all");
  const [dateRange, setDateRange] = useState<string>("Last 30 Days");
  const [format, setFormat] = useState<"CSV" | "JSON">("CSV");

  const members = useGymStore((s) => s.members);
  const plans = useGymStore((s) => s.plans);
  const payments = useGymStore((s) => s.payments);
  const invoices = useGymStore((s) => s.invoices);
  const attendance = useGymStore((s) => s.attendance);
  const leads = useGymStore((s) => s.leads);
  const staff = useGymStore((s) => s.staff);
  const expenses = useGymStore((s) => s.expenses);
  const inventory = useGymStore((s) => s.inventory);
  const exportHistory = useGymStore((s) => s.exportHistory);
  const logDataExport = useGymStore((s) => s.logDataExport);

  const previewDataset = useMemo(() => {
    const inScope = (gymId: string, branchId?: string) =>
      gymId === activeGymId && (branchScope === "all" || !branchId || branchId === branchScope);

    switch (category) {
      case "Members": {
        const list = members.filter((m) => inScope(m.gymId, m.branchId));
        return {
          headers: ["Member ID", "Full Name", "Phone", "Email", "Plan", "Status", "Join Date", "Expiry Date"],
          rows: list.map((m) => [m.memberCode, m.fullName, m.phone, m.email, m.currentPlanName, m.status, m.joinDate, m.planEndDate]),
        };
      }
      case "Memberships": {
        const list = plans.filter((p) => p.gymId === activeGymId);
        return {
          headers: ["Plan ID", "Plan Name", "Category", "Duration (Months)", "Price (INR)", "Active Subscribers", "Status"],
          rows: list.map((p) => [p.id, p.name, p.category ?? "Standard", p.durationMonths, p.priceInr, p.activeSubscribers, p.isActive ? "Active" : "Inactive"]),
        };
      }
      case "Payments": {
        const list = payments.filter((p) => inScope(p.gymId, p.branchId));
        return {
          headers: ["Receipt No", "Member Name", "Plan", "Amount (INR)", "Method", "Date", "Status"],
          rows: list.map((p) => [p.receiptNo, p.memberName, p.planName, p.amount, p.method, p.date, p.status]),
        };
      }
      case "Invoices": {
        const list = invoices.filter((i) => inScope(i.gymId, i.branchId));
        return {
          headers: ["Invoice No", "Member", "Plan", "Subtotal", "CGST", "SGST", "Total", "Balance Due", "Status"],
          rows: list.map((i) => [i.invoiceNo, i.memberName, i.planName, i.subtotal, i.cgst, i.sgst, i.total, i.balanceDue ?? 0, i.status]),
        };
      }
      case "Attendance": {
        const list = attendance.filter((a) => inScope(a.gymId, a.branchId));
        return {
          headers: ["Member Code", "Member Name", "Check-in Time", "Method", "Device", "Status"],
          rows: list.map((a) => [a.memberCode, a.memberName, a.checkInTime, a.method, a.deviceId, a.status]),
        };
      }
      case "Leads": {
        const list = leads.filter((l) => inScope(l.gymId, l.branchId));
        return {
          headers: ["Lead Name", "Phone", "Source", "Interested Plan", "Stage", "Assigned Staff", "Next Follow-up"],
          rows: list.map((l) => [l.fullName, l.phone, l.source, l.interestPlan, l.stage, l.assignedTo, l.nextFollowUp ?? ""]),
        };
      }
      case "Staff": {
        const list = staff.filter((s) => inScope(s.gymId, s.branchId));
        return {
          headers: ["Employee ID", "Name", "Role", "Department", "Phone", "Monthly Salary (INR)", "Status"],
          rows: list.map((s) => [s.employeeCode ?? s.id, s.name, s.role, s.department ?? "Operations", s.phone, s.baseSalary, s.employmentStatus ?? "Active"]),
        };
      }
      case "Expenses": {
        const list = expenses.filter((e) => inScope(e.gymId, e.branchId));
        return {
          headers: ["Title", "Category", "Vendor", "Amount (INR)", "Date", "Mode", "Status"],
          rows: list.map((e) => [e.title, e.category, e.vendor, e.amount, e.date, e.paymentMode, e.status]),
        };
      }
      case "Inventory": {
        const list = inventory.filter((i) => inScope(i.gymId, i.branchId));
        return {
          headers: ["SKU", "Product", "Category", "Qty", "Purchase Price", "Selling Price", "Status"],
          rows: list.map((i) => [i.sku, i.name, i.category, i.quantity, i.purchasePrice, i.sellingPrice, i.status]),
        };
      }
    }
  }, [category, activeGymId, branchScope, members, plans, payments, invoices, attendance, leads, staff, expenses, inventory]);

  const handleExport = () => {
    const branchLabel =
      branchScope === "all" ? "All Branches" : gymBranches.find((b) => b.id === branchScope)?.name ?? branchScope;
    const filename = `pulsefit-${category.toLowerCase()}-export.${format.toLowerCase()}`;

    if (format === "CSV") {
      exportRowsToCsv(filename, previewDataset.headers, previewDataset.rows);
    } else {
      const jsonRecords = previewDataset.rows.map((r) =>
        Object.fromEntries(previewDataset.headers.map((h, idx) => [h, r[idx]]))
      );
      const blob = new Blob([JSON.stringify(jsonRecords, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    }

    logDataExport({
      category,
      format,
      branchScope: branchLabel,
      dateRangeLabel: dateRange,
      recordCount: previewDataset.rows.length,
    });
    toast.success(`Exported ${previewDataset.rows.length} ${category} records as ${format} (Demo Data).`);
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
      <Card className="p-5 border-[#E4EAE5] lg:col-span-2 space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold text-[#202C2B]">Centralized Data Export & Reports</h3>
            <p className="text-xs text-[#84918D]">
              Select any operational dataset to download instant demo CSV or JSON reports.
            </p>
          </div>
          <Badge variant="default">
            Demo Export Engine
          </Badge>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          {EXPORT_CATEGORIES.map((item) => {
            const selected = category === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setCategory(item.key)}
                className={`rounded-lg border p-3 text-left transition cursor-pointer ${
                  selected
                    ? "border-[#075B55] bg-[#E8F3EF]"
                    : "border-[#E4EAE5] bg-white hover:bg-[#EEF2EA]"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-[#202C2B]">{item.label}</span>
                  <FileSpreadsheet className={`h-4 w-4 ${selected ? "text-[#075B55]" : "text-[#A3ADA8]"}`} />
                </div>
                <p className="mt-1 text-[11px] text-[#84918D] line-clamp-2">{item.description}</p>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 gap-4 rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label className="text-xs">Branch Scope</Label>
            <SelectField
              value={branchScope}
              onChange={(e) => setBranchScope(e.target.value)}
              options={[
                { label: "All Branches", value: "all" },
                ...gymBranches.map((b) => ({ label: b.name, value: b.id })),
              ]}
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Date Range</Label>
            <SelectField
              value={dateRange}
              onChange={(e) => setDateRange(e.target.value)}
              options={[
                { label: "Last 7 Days", value: "Last 7 Days" },
                { label: "Last 30 Days", value: "Last 30 Days" },
                { label: "Q4 2026", value: "Q4 2026" },
                { label: "FY 2026-27", value: "FY 2026-27" },
              ]}
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Export Format</Label>
            <SelectField
              value={format}
              onChange={(e) => setFormat(e.target.value as "CSV" | "JSON")}
              options={[
                { label: "CSV (.csv)", value: "CSV" },
                { label: "JSON (.json)", value: "JSON" },
              ]}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E4EAE5] pt-4">
          <p className="text-xs text-[#84918D]">
            Ready to export <strong className="text-[#202C2B]">{previewDataset.rows.length}</strong> rows from{" "}
            <strong className="text-[#202C2B]">{category}</strong> ({dateRange}).
          </p>
          <Button onClick={handleExport} className="bg-[#075B55] text-white hover:bg-[#064943]">
            <Download className="mr-1.5 h-4 w-4" />
            Export {format}
          </Button>
        </div>
      </Card>

      {/* Export History */}
      <Card className="p-5 border-[#E4EAE5] space-y-4">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-[#075B55]" />
          <h3 className="text-base font-semibold text-[#202C2B]">Export History</h3>
        </div>
        <div className="space-y-3">
          {exportHistory.map((item) => (
            <div key={item.id} className="rounded-lg border border-[#E4EAE5] p-3 text-xs space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-[#202C2B]">{item.category}</span>
                <Badge variant="neutral">{item.format}</Badge>
              </div>
              <p className="text-[#84918D]">
                {item.branchScope} · {item.recordCount} rows
              </p>
              <p className="text-[11px] text-[#A3ADA8]">
                {item.dateRangeLabel} · {item.exportedAt}
              </p>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
