"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  IndianRupee,
  MapPin,
  Pencil,
  Plus,
  Power,
  QrCode,
  UserPlus,
  Users,
} from "lucide-react";
import { useTenantContext } from "@/hooks/useFilteredData";
import { useGymStore } from "@/store/useGymStore";
import { useAuthStore } from "@/store/useAuthStore";
import { Branch } from "@/types/gym";
import { organizationsService } from "@/services/organizations.service";
import { staffService } from "@/services/staff.service";
import { KpiCard } from "@/components/shared/kpi-card";
import { ChartCard } from "@/components/shared/chart-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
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
import { toast } from "sonner";

function BranchFormDialog({
  open,
  onOpenChange,
  initial,
  onSave,
  saving,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  initial: Branch | null;
  onSave: (values: Omit<Branch, "id" | "gymId" | "activeMembers">) => Promise<void>;
  saving: boolean;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [code, setCode] = useState(initial?.code ?? "");
  const [city, setCity] = useState(initial?.city ?? "");
  const [address, setAddress] = useState(initial?.address ?? "");
  const [phone, setPhone] = useState(initial?.phone ?? "");
  const [email, setEmail] = useState(initial?.email ?? "");
  const [managerName, setManagerName] = useState(initial?.managerName ?? "");
  const [openingDate, setOpeningDate] = useState(initial?.openingDate ?? "");
  const [capacity, setCapacity] = useState(String(initial?.capacity ?? 300));
  const [monthlyRevenueTarget, setMonthlyRevenueTarget] = useState(String(initial?.monthlyRevenueTarget ?? 600000));
  const [openHours, setOpenHours] = useState(initial?.openHours ?? "06:00 AM – 10:00 PM");
  const [status, setStatus] = useState<Branch["status"]>(initial?.status ?? "Active");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !code.trim() || !city.trim()) {
      toast.error("Branch name, code, and city are required.");
      return;
    }
    if (phone.trim().length < 8 || phone.trim().length > 24) {
      toast.error("Enter a branch phone number between 8 and 24 characters.");
      return;
    }
    await onSave({
      name: name.trim(),
      code: code.trim().toUpperCase(),
      city: city.trim(),
      address: address.trim() || `${city.trim()} Main Center`,
      phone: phone.trim(),
      email: email.trim() || undefined,
      managerName: managerName.trim() || "Branch Manager",
      openingDate,
      capacity: Math.max(20, Number(capacity) || 250),
      monthlyRevenueTarget: Math.max(50000, Number(monthlyRevenueTarget) || 500000),
      openHours,
      status,
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle>{initial ? `Edit ${initial.name}` : "Create New Gym Branch"}</DialogTitle>
          <DialogDescription>Configure branch operations, capacity, manager & revenue target.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Branch Name *</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="HSR Layout Club" />
            </div>
            <div className="space-y-1.5">
              <Label>Branch Code *</Label>
              <Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="BLR-HSR" />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>City *</Label>
              <Input value={city} onChange={(e) => setCity(e.target.value)} placeholder="Bengaluru" />
            </div>
            <div className="space-y-1.5">
              <Label>Branch Manager</Label>
              <Input value={managerName} onChange={(e) => setManagerName(e.target.value)} placeholder="Meera Nair" />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Street Address</Label>
            <Input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="27th Main, HSR Sector 1..." />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label>Phone *</Label>
              <Input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98765 43210"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Email</Label>
              <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="hsr@ironpeak.in" />
            </div>
            <div className="space-y-1.5">
              <Label>Opening Date</Label>
              <Input type="date" value={openingDate} onChange={(e) => setOpeningDate(e.target.value)} />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label>Member Capacity</Label>
              <Input type="number" value={capacity} onChange={(e) => setCapacity(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Monthly Target (₹)</Label>
              <Input type="number" value={monthlyRevenueTarget} onChange={(e) => setMonthlyRevenueTarget(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Operational Status</Label>
              <SelectField
                value={status}
                onChange={(e) => setStatus(e.target.value as Branch["status"])}
                options={[
                  { label: "Active", value: "Active" },
                  { label: "Inactive", value: "Inactive" },
                  { label: "Maintenance", value: "Maintenance" },
                  { label: "Launching Soon", value: "Launching Soon" },
                ]}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Operating Hours</Label>
            <Input value={openHours} onChange={(e) => setOpenHours(e.target.value)} />
          </div>

          <div className="mt-4 flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={saving} className="bg-[#075B55] text-white hover:bg-[#064943]">
              {saving ? "Saving..." : initial ? "Save Branch" : "Create Branch"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function BranchesOverview() {
  const { activeGymId, activeBranchId, gymBranches } = useTenantContext();
  const members = useGymStore((s) => s.members);
  const payments = useGymStore((s) => s.payments);
  const attendance = useGymStore((s) => s.attendance);
  const staff = useGymStore((s) => s.staff);
  const expenses = useGymStore((s) => s.expenses);
  const updateStaff = useGymStore((s) => s.updateStaff);
  const upsertBranch = useAuthStore((s) => s.upsertBranch);
  const refreshBranches = useAuthStore((s) => s.refreshBranches);
  const canManageBranches = useAuthStore((s) => s.hasPermission("branches.manage"));
  const hydrateFromBackend = useGymStore((s) => s.hydrateFromBackend);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Branch | null>(null);
  const [assignBranchTarget, setAssignBranchTarget] = useState<Branch | null>(null);
  const [selectedStaffId, setSelectedStaffId] = useState<string>("");
  const [isSavingBranch, setIsSavingBranch] = useState(false);
  const [isAssigningStaff, setIsAssigningStaff] = useState(false);

  const gymStaff = useMemo(() => staff.filter((s) => s.gymId === activeGymId), [staff, activeGymId]);

  const branchRows = useMemo(() => {
    return gymBranches
      .filter((branch) => activeBranchId === "all" || branch.id === activeBranchId)
      .map((br) => {
        const brMembers = members.filter((m) => m.branchId === br.id);
        const brPayments = payments
          .filter(
            (p) =>
              p.branchId === br.id &&
              (p.status === "Paid" || p.status === "Partially Paid")
          )
          .reduce((s, p) => s + (p.amountPaid ?? p.amount), 0);
        const brExpenses = expenses.filter((e) => e.branchId === br.id).reduce((s, e) => s + e.amount, 0);
        const brAttendance = attendance.filter((a) => a.branchId === br.id).length;
        const brStaff = gymStaff.filter((s) => s.branchId === br.id).length;
        return {
          branch: br,
          memberCount: brMembers.length,
          revenue: brPayments,
          expenses: brExpenses,
          attendanceCount: brAttendance,
          staffCount: brStaff,
        };
      });
  }, [gymBranches, activeBranchId, members, payments, expenses, attendance, gymStaff]);

  const totals = useMemo(() => {
    return {
      totalBranches: gymBranches.length,
      activeBranches: gymBranches.filter((b) => b.status === "Active").length,
      combinedRevenue: branchRows.reduce((s, r) => s + r.revenue, 0),
      totalMembers: branchRows.reduce((s, r) => s + r.memberCount, 0),
      totalStaff: gymStaff.length,
    };
  }, [gymBranches, branchRows, gymStaff]);

  const chartData = branchRows.map((r) => ({
    name: r.branch.code,
    revenue: r.revenue,
    target: r.branch.monthlyRevenueTarget,
    expenses: r.expenses,
  }));

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <KpiCard title="Total Branches" value={String(totals.totalBranches)} subtitle="Under active gym" icon={Building2} />
        <KpiCard title="Active Branches" value={String(totals.activeBranches)} delta="Operational" deltaType="up" icon={CheckCircle2} />
        <KpiCard title="Combined Revenue" value={formatINR(totals.combinedRevenue)} subtitle="Across visible branches" icon={IndianRupee} />
        <KpiCard title="Total Members" value={String(totals.totalMembers)} subtitle="Active roster" icon={Users} />
        <KpiCard title="Total Staff" value={String(totals.totalStaff)} subtitle="Trainers & ops" icon={Users} />
      </div>

      {/* Comparison Chart + Action Bar */}
      <ChartCard
        title="Branch Revenue vs Monthly Target"
        description="Compare collections, targets & expenses across locations"
        rightSlot={
          canManageBranches ? (
            <Button
              size="sm"
              className="bg-[#075B55] text-white hover:bg-[#064943]"
              onClick={() => {
                setEditing(null);
                setFormOpen(true);
              }}
            >
              <Plus className="mr-1.5 h-4 w-4" />
              Add Branch
            </Button>
          ) : null
        }
      >
        <div className="h-[260px] w-full min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E4EAE5" vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 12, fill: "#84918D" }} />
              <YAxis tickFormatter={(v) => `₹${Math.round(v / 1000)}k`} tick={{ fontSize: 11 }} />
              <Tooltip formatter={(value) => formatINR(Number(value ?? 0))} />
              <Legend />
              <Bar dataKey="revenue" name="Collected Revenue" fill="#075B55" radius={[4, 4, 0, 0]} />
              <Bar dataKey="target" name="Monthly Target" fill="#202C2B" radius={[4, 4, 0, 0]} />
              <Bar dataKey="expenses" name="Expenses" fill="#A3ADA8" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </ChartCard>

      {/* Branch Directory Cards */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {branchRows.map(({ branch, revenue, memberCount, attendanceCount, staffCount }) => {
          const pct = Math.min(100, Math.round((memberCount / branch.capacity) * 100));
          return (
            <Card key={branch.id} className="border-[#E4EAE5] p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-semibold text-[#202C2B]">{branch.name}</h3>
                    <Badge variant="neutral" className="text-[10px]">{branch.code}</Badge>
                  </div>
                  <p className="mt-1 flex items-center gap-1 text-xs text-[#84918D]">
                    <MapPin className="h-3.5 w-3.5 text-[#075B55]" />
                    {branch.address}
                  </p>
                </div>
                <StatusBadge status={branch.status} />
              </div>

              <div className="grid grid-cols-2 gap-3 rounded-lg bg-[#EEF2EA] p-3 text-xs sm:grid-cols-4">
                <div>
                  <p className="text-[#84918D]">Manager</p>
                  <p className="mt-0.5 font-semibold text-[#202C2B]">{branch.managerName}</p>
                </div>
                <div>
                  <p className="text-[#84918D]">Revenue</p>
                  <p className="mt-0.5 font-semibold text-[#075B55]">{formatINR(revenue)}</p>
                </div>
                <div>
                  <p className="text-[#84918D]">Staff / Check-ins</p>
                  <p className="mt-0.5 font-semibold text-[#202C2B]">{staffCount} staff · {attendanceCount} logs</p>
                </div>
                <div>
                  <p className="text-[#84918D]">Opened</p>
                  <p className="mt-0.5 font-semibold text-[#202C2B]">
                    {branch.openingDate ? formatDate(branch.openingDate) : "2024"}
                  </p>
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs text-[#84918D]">
                  <span>Capacity utilization ({memberCount} / {branch.capacity})</span>
                  <span className="font-medium text-[#202C2B]">{pct}%</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[#EEF2EA] overflow-hidden">
                  <div className="h-full rounded-full bg-[#075B55]" style={{ width: `${pct}%` }} />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EEF2EA] pt-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {canManageBranches && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setEditing(branch);
                        setFormOpen(true);
                      }}
                    >
                      <Pencil className="mr-1 h-3.5 w-3.5" />
                      Edit
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setAssignBranchTarget(branch);
                      setSelectedStaffId(gymStaff[0]?.id ?? "");
                    }}
                  >
                    <UserPlus className="mr-1 h-3.5 w-3.5" />
                    Assign Staff
                  </Button>
                  {canManageBranches && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        const status = branch.status === "Active" ? "Inactive" : "Active";
                        try {
                          const updated = await organizationsService.updateBranch(branch.id, { status });
                          upsertBranch(updated);
                          await refreshBranches();
                          await hydrateFromBackend();
                          toast.success(`${branch.name} marked ${status}.`);
                        } catch (error) {
                          toast.error(error instanceof Error ? error.message : "Could not update branch status.");
                        }
                      }}
                    >
                      <Power className="mr-1 h-3.5 w-3.5" />
                      {branch.status === "Active" ? "Deactivate" : "Activate"}
                    </Button>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/settings/branches/${branch.id}?tab=portal-qr`}
                    className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#075B55] bg-[#E8F3EF] px-3 text-xs font-semibold text-[#075B55] hover:bg-[#DCECE5]"
                  >
                    <QrCode className="h-3.5 w-3.5" />
                    Member Portal QR
                  </Link>
                  <Link
                    href={`/settings/branches/${branch.id}`}
                    className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#202C2B] px-3 text-xs font-medium text-white hover:bg-[#064943]"
                  >
                    Branch Details
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      <BranchFormDialog
        key={editing?.id ?? (formOpen ? "new-br" : "closed-br")}
        open={formOpen}
        onOpenChange={(o) => {
          setFormOpen(o);
          if (!o) setEditing(null);
        }}
        initial={editing}
        saving={isSavingBranch}
        onSave={async (values) => {
          setIsSavingBranch(true);
          try {
            const branch = editing
              ? await organizationsService.updateBranch(editing.id, values)
              : await organizationsService.createBranch(values);
            upsertBranch(branch);
            await refreshBranches();
            await hydrateFromBackend();
            toast.success(`${editing ? "Updated" : "Created"} branch ${values.name}`);
            setFormOpen(false);
            setEditing(null);
          } catch (error) {
            toast.error(error instanceof Error ? error.message : "Could not save branch.");
          } finally {
            setIsSavingBranch(false);
          }
        }}
      />

      <Dialog open={Boolean(assignBranchTarget)} onOpenChange={(o) => !o && setAssignBranchTarget(null)}>
        <DialogContent className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle>Assign Staff to {assignBranchTarget?.name}</DialogTitle>
            <DialogDescription>Reassign an existing team member to this branch.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label>Select Staff Member</Label>
            <SelectField
              value={selectedStaffId}
              onChange={(e) => setSelectedStaffId(e.target.value)}
              options={gymStaff.map((s) => ({ label: `${s.name} (${s.role})`, value: s.id }))}
            />
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setAssignBranchTarget(null)}>Cancel</Button>
            <Button
              disabled={isAssigningStaff}
              className="bg-[#075B55] text-white hover:bg-[#064943]"
              onClick={async () => {
                if (!assignBranchTarget || !selectedStaffId) return;
                setIsAssigningStaff(true);
                try {
                  await staffService.update(selectedStaffId, { branchId: assignBranchTarget.id });
                  updateStaff(selectedStaffId, { branchId: assignBranchTarget.id });
                  const person = gymStaff.find((s) => s.id === selectedStaffId);
                  toast.success(`Assigned ${person?.name ?? "staff"} to ${assignBranchTarget.name}`);
                  setAssignBranchTarget(null);
                } catch (error) {
                  toast.error(error instanceof Error ? error.message : "Could not assign staff to this branch.");
                } finally {
                  setIsAssigningStaff(false);
                }
              }}
            >
              {isAssigningStaff ? "Assigning..." : "Confirm Assignment"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
