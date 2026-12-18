"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Download, Edit3, Eye, Power, Search, UserPlus } from "lucide-react";
import { DataTable, ColumnDef } from "@/components/shared/data-table";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { mapStaff } from "@/lib/backend-mappers";
import { staffService } from "@/services/staff.service";
import { StaffMember } from "@/types/gym";
import { formatDate, getInitials } from "@/lib/format";
import { exportRowsToCsv } from "@/components/marketing/marketing-helpers";
import { toast } from "sonner";

interface StaffDirectoryProps {
  isLoading?: boolean;
  loadError?: string | null;
  onRetry?: () => void;
  onAddClick?: () => void;
  onEditStaff?: (staff: StaffMember) => void;
}

export function StaffDirectory({
  isLoading = false,
  loadError,
  onRetry,
  onAddClick,
  onEditStaff,
}: StaffDirectoryProps) {
  const { activeGymId, filterByScope, getBranchName } = useTenantContext();
  const staff = useGymStore((s) => s.staff);

  const [search, setSearch] = useState("");
  const [deptFilter, setDeptFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [deleteTarget, setDeleteTarget] = useState<StaffMember | null>(null);
  const [busyStaffId, setBusyStaffId] = useState<string | null>(null);

  const syncStaff = (record: Record<string, unknown>) => {
    const savedStaff = mapStaff(record, activeGymId);
    useGymStore.setState((state) => ({
      staff: [savedStaff, ...state.staff.filter((item) => item.id !== savedStaff.id)],
    }));
  };

  const handleToggleStaffActive = async (staffMember: StaffMember, isActive: boolean) => {
    setBusyStaffId(staffMember.id);
    try {
      const record = isActive
        ? await staffService.deactivate(staffMember.id)
        : await staffService.activate(staffMember.id);
      syncStaff(record);
      toast.success(`${staffMember.name} marked ${isActive ? "Inactive" : "Active"}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update staff status.");
    } finally {
      setBusyStaffId(null);
    }
  };

  const handleDeactivateStaff = async () => {
    if (!deleteTarget) return;
    setBusyStaffId(deleteTarget.id);
    try {
      const record = await staffService.deactivate(deleteTarget.id, "Deactivated from staff directory");
      syncStaff(record);
      toast.success(`${deleteTarget.name} deactivated`);
      setDeleteTarget(null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not deactivate staff member.");
    } finally {
      setBusyStaffId(null);
    }
  };

  const scopedStaff = useMemo(() => filterByScope(staff), [filterByScope, staff]);

  const filteredStaff = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedStaff.filter((s) => {
      if (deptFilter !== "All" && (s.department ?? "Operations") !== deptFilter) return false;
      const empStatus = s.employmentStatus ?? "Active";
      if (statusFilter !== "All" && empStatus !== statusFilter) return false;
      if (
        q &&
        !s.name.toLowerCase().includes(q) &&
        !s.role.toLowerCase().includes(q) &&
        !(s.employeeCode ?? "").toLowerCase().includes(q) &&
        !s.phone.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [scopedStaff, search, deptFilter, statusFilter]);

  const columns: ColumnDef<StaffMember>[] = [
    {
      key: "name",
      header: "Staff Member",
      sortable: true,
      sortValue: (s) => s.name,
      render: (s) => (
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#202C2B] text-[11px] font-bold text-white">
            {getInitials(s.name)}
          </div>
          <div>
            <Link href={`/staff/${s.id}`} className="font-medium text-[#202C2B] hover:text-[#075B55]">
              {s.name}
            </Link>
            <p className="text-[11px] text-[#84918D]">{s.email}</p>
          </div>
        </div>
      ),
    },
    {
      key: "code",
      header: "Employee ID",
      sortable: true,
      sortValue: (s) => s.employeeCode ?? s.id,
      render: (s) => <span className="font-mono text-xs text-[#202C2B]">{s.employeeCode ?? s.id.toUpperCase()}</span>,
    },
    {
      key: "designation",
      header: "Designation & Dept",
      render: (s) => (
        <div>
          <p className="text-xs font-medium text-[#202C2B]">{s.role}</p>
          <p className="text-[11px] text-[#84918D]">{s.department ?? "Operations"}</p>
        </div>
      ),
    },
    {
      key: "phone",
      header: "Phone",
      render: (s) => <span className="font-mono text-xs text-[#84918D]">{s.phone}</span>,
    },
    {
      key: "branch",
      header: "Assigned Branch",
      render: (s) => <span className="text-xs text-[#202C2B]">{getBranchName(s.branchId)}</span>,
    },
    {
      key: "joiningDate",
      header: "Joining Date",
      sortable: true,
      sortValue: (s) => s.joinDate,
      render: (s) => <span className="text-xs text-[#84918D]">{formatDate(s.joinDate)}</span>,
    },
    {
      key: "status",
      header: "Status",
      render: (s) => <StatusBadge status={s.employmentStatus ?? "Active"} />,
    },
    {
      key: "actions",
      header: "Actions",
      className: "text-right",
      render: (s) => {
        const isActive = (s.employmentStatus ?? "Active") === "Active";
        return (
          <div className="flex items-center justify-end gap-1">
            <Link href={`/staff/${s.id}`}>
              <Button variant="ghost" size="icon" className="h-7 w-7" title="View Profile">
                <Eye className="h-3.5 w-3.5" />
              </Button>
            </Link>
            {onEditStaff ? (
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                title="Edit Staff"
                onClick={() => onEditStaff(s)}
              >
                <Edit3 className="h-3.5 w-3.5" />
              </Button>
            ) : null}
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              title={isActive ? "Deactivate" : "Activate"}
              disabled={busyStaffId === s.id}
              onClick={() => void handleToggleStaffActive(s, isActive)}
            >
              <Power className={`h-3.5 w-3.5 ${isActive ? "text-[#27845C]" : "text-[#A3ADA8]"}`} />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-[#D96C6C] hover:text-[#D96C6C]"
              title="Deactivate Staff"
              onClick={() => setDeleteTarget(s)}
            >
              <Power className="h-3.5 w-3.5" />
            </Button>
          </div>
        );
      },
    },
  ];

  const handleExport = () => {
    exportRowsToCsv(
      "staff-directory.csv",
      ["Employee ID", "Name", "Designation", "Department", "Phone", "Email", "Branch", "Joining Date", "Status"],
      filteredStaff.map((s) => [
        s.employeeCode ?? s.id,
        s.name,
        s.role,
        s.department ?? "Operations",
        s.phone,
        s.email,
        getBranchName(s.branchId),
        s.joinDate,
        s.employmentStatus ?? "Active",
      ])
    );
    toast.success(`Exported ${filteredStaff.length} staff records to CSV`);
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex flex-1 flex-wrap items-center gap-2.5 min-w-[260px]">
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#A3ADA8]" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, ID, phone..."
                className="pl-9"
              />
            </div>
            <div className="w-40">
              <SelectField
                value={deptFilter}
                onChange={(e) => setDeptFilter(e.target.value)}
                options={[
                  { label: "All Departments", value: "All" },
                  { label: "Operations", value: "Operations" },
                  { label: "Front Desk", value: "Front Desk" },
                  { label: "Sales & CRM", value: "Sales & CRM" },
                  { label: "Nutrition", value: "Nutrition" },
                  { label: "Housekeeping", value: "Housekeeping" },
                ]}
              />
            </div>
            <div className="w-36">
              <SelectField
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                options={[
                  { label: "All Statuses", value: "All" },
                  { label: "Active", value: "Active" },
                  { label: "Inactive", value: "Inactive" },
                ]}
              />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={handleExport}>
              <Download className="h-4 w-4" />
              Export CSV
            </Button>
            {onAddClick ? (
              <Button onClick={onAddClick}>
                <UserPlus className="h-4 w-4" />
                Add Staff
              </Button>
            ) : null}
          </div>
        </CardContent>
      </Card>

      {loadError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          <span>Could not load staff records: {loadError}</span>
          {onRetry ? (
            <Button variant="outline" size="sm" onClick={onRetry}>
              Retry
            </Button>
          ) : null}
        </div>
      ) : null}
      <DataTable
        data={filteredStaff}
        columns={columns}
        pageSize={8}
        emptyMessage={
          isLoading
            ? "Loading staff members..."
            : loadError
              ? "Staff list is unavailable. Retry the request above."
              : "No staff members match your filters."
        }
      />

      <Dialog open={Boolean(deleteTarget)} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Deactivate Staff Member</DialogTitle>
            <DialogDescription>
              Are you sure you want to deactivate <strong>{deleteTarget?.name}</strong>? Their staff record will
              remain in the database.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={!deleteTarget || busyStaffId === deleteTarget.id}
              onClick={() => void handleDeactivateStaff()}
            >
              {busyStaffId === deleteTarget?.id ? "Saving..." : "Deactivate Staff"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
