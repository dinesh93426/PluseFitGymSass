"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ArrowLeft,
  Building2,
  Calendar,
  IndianRupee,
  Mail,
  MapPin,
  Phone,
  Receipt,
  ScanLine,
  Users,
} from "lucide-react";
import { useGymStore } from "@/store/useGymStore";
import { useAuthStore } from "@/store/useAuthStore";
import { organizationsService } from "@/services/organizations.service";
import { mapBranch } from "@/lib/backend-mappers";
import type { Branch } from "@/types/gym";
import { KpiCard } from "@/components/shared/kpi-card";
import { ChartCard } from "@/components/shared/chart-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BranchPortalQrCard } from "@/components/branches/branch-portal-qr-card";
import { formatDate, formatINR } from "@/lib/format";

function BranchDetailInner() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const branchId = params?.id ?? "";
  const initialTab = searchParams?.get("tab") || "overview";

  const [branchResult, setBranchResult] = useState<{
    id: string;
    branch: Branch | null;
    error: string | null;
  } | null>(null);
  const branch = branchResult?.id === branchId ? branchResult.branch : null;
  const branchError =
    branchResult?.id === branchId ? branchResult.error : branchId ? null : "A branch ID is required.";
  const isLoadingBranch = Boolean(branchId) && branchResult?.id !== branchId;
  const upsertBranch = useAuthStore((s) => s.upsertBranch);
  const hydrateFromBackend = useGymStore((s) => s.hydrateFromBackend);
  const members = useGymStore((s) => s.members);
  const payments = useGymStore((s) => s.payments);
  const attendance = useGymStore((s) => s.attendance);
  const staff = useGymStore((s) => s.staff);
  const expenses = useGymStore((s) => s.expenses);

  useEffect(() => {
    let active = true;

    const loadBranch = async () => {
      try {
        const backendBranch = await organizationsService.getBranch(branchId);
        if (!active) return;
        upsertBranch(backendBranch);
        setBranchResult({
          id: branchId,
          branch: mapBranch({ ...backendBranch }, backendBranch.organizationId),
          error: null,
        });
        await hydrateFromBackend(branchId);
      } catch (error) {
        if (!active) return;
        setBranchResult({
          id: branchId,
          branch: null,
          error: error instanceof Error ? error.message : "Unable to load branch.",
        });
      }
    };

    if (branchId) void loadBranch();

    return () => {
      active = false;
    };
  }, [branchId, hydrateFromBackend, upsertBranch]);

  const branchData = useMemo(() => {
    const brMembers = members.filter((m) => m.branchId === branchId);
    const brPayments = payments.filter((p) => p.branchId === branchId);
    const brAttendance = attendance.filter((a) => a.branchId === branchId);
    const brStaff = staff.filter((s) => s.branchId === branchId);
    const brExpenses = expenses.filter((e) => e.branchId === branchId);
    const revenue = brPayments
      .filter((p) => p.status === "Paid" || p.status === "Partially Paid")
      .reduce((s, p) => s + (p.amountPaid ?? p.amount), 0);
    const expTotal = brExpenses.reduce((s, e) => s + e.amount, 0);
    return { brMembers, brPayments, brAttendance, brStaff, brExpenses, revenue, expTotal };
  }, [branchId, members, payments, attendance, staff, expenses]);

  if (isLoadingBranch) {
    return <div className="p-6 text-sm text-[#84918D]">Loading branch details...</div>;
  }

  if (!branch) {
    return (
      <Card className="p-8 text-center space-y-3 border-[#E4EAE5]">
        <p className="text-base font-semibold text-[#202C2B]">
          {branchError ? "Unable to load branch" : "Branch not found"}
        </p>
        <p className="text-xs text-[#84918D]">{branchError ?? "The requested branch could not be found."}</p>
        <Link
          href="/settings/branches"
          className="inline-flex h-9 items-center justify-center rounded-lg border border-[#E4EAE5] bg-white px-4 text-sm font-medium text-[#202C2B] hover:bg-[#EEF2EA]"
        >
          Back to Branches
        </Link>
      </Card>
    );
  }

  const currentMonth = new Date();
  const revenueChart = Array.from({ length: 5 }, (_, index) => {
    const monthDate = new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 4 + index, 1);
    const year = monthDate.getFullYear();
    const month = monthDate.getMonth();
    const revenue = branchData.brPayments
      .filter((payment) => {
        const paymentDate = new Date(payment.date);
        return (payment.status === "Paid" || payment.status === "Partially Paid") &&
          paymentDate.getFullYear() === year &&
          paymentDate.getMonth() === month;
      })
      .reduce((total, payment) => total + (payment.amountPaid ?? payment.amount), 0);
    const expenses = branchData.brExpenses
      .filter((expense) => {
        const expenseDate = new Date(expense.date);
        return expenseDate.getFullYear() === year && expenseDate.getMonth() === month;
      })
      .reduce((total, expense) => total + expense.amount, 0);
    return {
      month: monthDate.toLocaleString("en-IN", { month: "short" }),
      revenue,
      expenses,
    };
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/settings/branches"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#E4EAE5] bg-white text-[#202C2B] hover:bg-[#EEF2EA]"
            aria-label="Back to Branches"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold text-[#202C2B]">{branch.name}</h1>
              <Badge variant="neutral">{branch.code}</Badge>
              <StatusBadge status={branch.status} />
            </div>
            <p className="text-xs text-[#84918D]">
              Manager: {branch.managerName} · {branch.openHours}
            </p>
          </div>
        </div>
        <Badge variant="default">Branch Analytics</Badge>
      </div>

      {/* Overview Contact Banner */}
      <Card className="p-4 border-[#E4EAE5] grid grid-cols-1 gap-3 text-xs sm:grid-cols-4">
        <div className="flex items-center gap-2 text-[#84918D]">
          <MapPin className="h-4 w-4 text-[#075B55]" />
          <span>{branch.address}</span>
        </div>
        <div className="flex items-center gap-2 text-[#84918D]">
          <Phone className="h-4 w-4 text-[#075B55]" />
          <span>{branch.phone}</span>
        </div>
        <div className="flex items-center gap-2 text-[#84918D]">
          <Mail className="h-4 w-4 text-[#075B55]" />
          <span>{branch.email ?? "ops@ironpeak.in"}</span>
        </div>
        <div className="flex items-center gap-2 text-[#84918D]">
          <Calendar className="h-4 w-4 text-[#075B55]" />
          <span>Opened: {branch.openingDate ? formatDate(branch.openingDate) : "2024"}</span>
        </div>
      </Card>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard title="Branch Revenue" value={formatINR(branchData.revenue)} subtitle={`Target: ${formatINR(branch.monthlyRevenueTarget)}`} icon={IndianRupee} />
        <KpiCard title="Branch Members" value={String(branchData.brMembers.length)} subtitle="Branch member profiles" icon={Users} />
        <KpiCard title="Attendance Logs" value={String(branchData.brAttendance.length)} subtitle="Recent check-ins" icon={ScanLine} />
        <KpiCard title="Branch Expenses" value={formatINR(branchData.expTotal)} subtitle={`${branchData.brStaff.length} assigned staff`} icon={Receipt} />
      </div>

      <Tabs defaultValue={initialTab} className="space-y-4">
        <TabsList className="flex flex-wrap h-auto gap-1 bg-white border border-[#E4EAE5] p-1">
          <TabsTrigger value="overview">Revenue & Expenses</TabsTrigger>
          <TabsTrigger value="members">Memberships ({branchData.brMembers.length})</TabsTrigger>
          <TabsTrigger value="attendance">Attendance ({branchData.brAttendance.length})</TabsTrigger>
          <TabsTrigger value="staff">Staff ({branchData.brStaff.length})</TabsTrigger>
          <TabsTrigger value="activities">Recent Activities</TabsTrigger>
          <TabsTrigger value="portal-qr">Member Portal QR</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-4">
          <ChartCard title="Branch Monthly Revenue vs Expenses" description="Recorded revenue and expenses for the last five months">
            <div className="h-[260px] w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={revenueChart}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E4EAE5" vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 12, fill: "#84918D" }} />
                  <YAxis tickFormatter={(v) => `₹${Math.round(v / 1000)}k`} tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(value) => formatINR(Number(value ?? 0))} />
                  <Bar dataKey="revenue" name="Revenue" fill="#075B55" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="expenses" name="Expenses" fill="#202C2B" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </ChartCard>
          <Card className="p-5 border-[#E4EAE5] space-y-2">
            <h3 className="text-sm font-semibold text-[#202C2B]">Branch Operating Expenses</h3>
            {branchData.brExpenses.length === 0 ? (
              <p className="text-xs text-[#84918D]">No expenses recorded for this branch.</p>
            ) : (
              branchData.brExpenses.map((e) => (
                <div key={e.id} className="flex items-center justify-between border-b border-[#EEF2EA] py-2 text-xs last:border-0">
                  <div>
                    <p className="font-medium text-[#202C2B]">{e.title}</p>
                    <p className="text-[#84918D]">{e.category} · {e.vendor} · {formatDate(e.date)}</p>
                  </div>
                  <span className="font-semibold text-[#202C2B]">{formatINR(e.amount)}</span>
                </div>
              ))
            )}
          </Card>
        </TabsContent>

        <TabsContent value="members">
          <Card className="p-5 border-[#E4EAE5] space-y-2">
            <h3 className="text-sm font-semibold text-[#202C2B]">Branch Member Roster</h3>
            <div className="divide-y divide-[#EEF2EA]">
              {branchData.brMembers.map((m) => (
                <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
                  <div>
                    <p className="font-medium text-[#202C2B]">{m.fullName} ({m.memberCode})</p>
                    <p className="text-[#84918D]">{m.currentPlanName} · Expires {formatDate(m.planEndDate)}</p>
                  </div>
                  <StatusBadge status={m.status} />
                </div>
              ))}
            </div>
          </Card>
        </TabsContent>

        <TabsContent value="attendance">
          <Card className="p-5 border-[#E4EAE5] space-y-2">
            <h3 className="text-sm font-semibold text-[#202C2B]">Recent Branch Check-ins</h3>
            <div className="divide-y divide-[#EEF2EA]">
              {branchData.brAttendance.map((a) => (
                <div key={a.id} className="flex items-center justify-between py-2.5 text-xs">
                  <div>
                    <p className="font-medium text-[#202C2B]">{a.memberName} ({a.memberCode})</p>
                    <p className="text-[#84918D]">{a.method} · {a.deviceId} · {a.checkInTime}</p>
                  </div>
                  <StatusBadge status={a.status} />
                </div>
              ))}
            </div>
          </Card>
        </TabsContent>

        <TabsContent value="staff">
          <Card className="p-5 border-[#E4EAE5] space-y-2">
            <h3 className="text-sm font-semibold text-[#202C2B]">Assigned Team & Staff</h3>
            <div className="divide-y divide-[#EEF2EA]">
              {branchData.brStaff.map((s) => (
                <div key={s.id} className="flex items-center justify-between py-2.5 text-xs">
                  <div>
                    <p className="font-medium text-[#202C2B]">{s.name}</p>
                    <p className="text-[#84918D]">{s.role} · Shift: {s.shift}</p>
                  </div>
                  <StatusBadge status={s.employmentStatus ?? "Active"} />
                </div>
              ))}
            </div>
          </Card>
        </TabsContent>

        <TabsContent value="activities">
          <Card className="p-5 border-[#E4EAE5] space-y-3">
            <div className="flex items-center gap-2">
              <Building2 className="h-4 w-4 text-[#075B55]" />
              <h3 className="text-sm font-semibold text-[#202C2B]">Recent Branch Activity Stream</h3>
            </div>
            {branchData.brPayments.slice(0, 6).map((p) => (
              <div key={p.id} className="flex items-center justify-between border-b border-[#EEF2EA] py-2 text-xs last:border-0">
                <div>
                  <p className="font-medium text-[#202C2B]">Payment {p.receiptNo} — {p.memberName}</p>
                  <p className="text-[#84918D]">{p.planName} via {p.method} · {formatDate(p.date)}</p>
                </div>
                <span className="font-semibold text-[#27845C]">{formatINR(p.amount)}</span>
              </div>
            ))}
          </Card>
        </TabsContent>

        <TabsContent value="portal-qr">
          <BranchPortalQrCard branchId={branch.id} branchName={branch.name} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

export default function BranchDetailPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-[#84918D]">Loading branch details...</div>}>
      <BranchDetailInner />
    </Suspense>
  );
}
