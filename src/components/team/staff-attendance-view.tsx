"use client";

import React, { useMemo, useState } from "react";
import { AlertTriangle, Clock, Download, Edit3, UserCheck, UserX } from "lucide-react";
import { KpiCard } from "@/components/shared/kpi-card";
import { DataTable, ColumnDef } from "@/components/shared/data-table";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SelectField } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { StaffAttendanceRecord } from "@/types/gym";
import { formatDate } from "@/lib/format";
import { exportRowsToCsv } from "@/components/marketing/marketing-helpers";
import { toast } from "sonner";

export function StaffAttendanceView() {
  const { filterByScope } = useTenantContext();
  const staff = useGymStore((s) => s.staff);
  const staffAttendance = useGymStore((s) => s.staffAttendance);
  const toggleStaffAttendance = useGymStore((s) => s.toggleStaffAttendance);
  const correctStaffAttendance = useGymStore((s) => s.correctStaffAttendance);

  const [dateFilter, setDateFilter] = useState("All");
  const [staffFilter, setStaffFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");

  // Correction modal
  const [editingRec, setEditingRec] = useState<StaffAttendanceRecord | null>(null);
  const [corrIn, setCorrIn] = useState("");
  const [corrOut, setCorrOut] = useState("");
  const [corrHours, setCorrHours] = useState("");
  const [corrStatus, setCorrStatus] = useState<StaffAttendanceRecord["status"]>("Present");
  const [corrNotes, setCorrNotes] = useState("");

  const scopedStaff = useMemo(() => filterByScope(staff), [filterByScope, staff]);
  const scopedAttendance = useMemo(() => filterByScope(staffAttendance), [filterByScope, staffAttendance]);

  const filteredRecords = useMemo(() => {
    return scopedAttendance.filter((r) => {
      if (dateFilter !== "All" && r.date !== dateFilter) return false;
      if (staffFilter !== "All" && r.staffId !== staffFilter) return false;
      if (statusFilter !== "All" && r.status !== statusFilter) return false;
      return true;
    });
  }, [scopedAttendance, dateFilter, staffFilter, statusFilter]);

  const presentToday = scopedStaff.filter((s) => s.attendanceToday === "Checked In").length;
  const absentToday = scopedStaff.filter((s) => s.attendanceToday === "Absent").length;
  const lateToday = scopedAttendance.filter((r) => r.date === "2026-12-11" && r.isLate).length;

  const openCorrection = (rec: StaffAttendanceRecord) => {
    setEditingRec(rec);
    setCorrIn(rec.checkInTime ?? "09:00 AM");
    setCorrOut(rec.checkOutTime ?? "06:00 PM");
    setCorrHours(rec.workingHours);
    setCorrStatus(rec.status);
    setCorrNotes(rec.notes ?? "");
  };

  const handleSaveCorrection = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRec) return;
    correctStaffAttendance(editingRec.id, {
      checkInTime: corrIn,
      checkOutTime: corrOut,
      workingHours: corrHours,
      status: corrStatus,
      isLate: corrStatus === "Late",
      notes: corrNotes,
    });
    toast.success(`Corrected attendance log for ${editingRec.staffName}`);
    setEditingRec(null);
  };

  const columns: ColumnDef<StaffAttendanceRecord>[] = [
    {
      key: "staff",
      header: "Staff Member",
      sortable: true,
      sortValue: (r) => r.staffName,
      render: (r) => (
        <div>
          <p className="font-medium text-[#202C2B]">{r.staffName}</p>
          <p className="text-[11px] text-[#84918D]">{r.role}</p>
        </div>
      ),
    },
    {
      key: "date",
      header: "Date",
      sortable: true,
      sortValue: (r) => r.date,
      render: (r) => <span className="text-xs text-[#202C2B]">{formatDate(r.date)}</span>,
    },
    {
      key: "in",
      header: "Check-in",
      render: (r) => <span className="font-mono text-xs text-[#202C2B]">{r.checkInTime ?? "—"}</span>,
    },
    {
      key: "out",
      header: "Check-out",
      render: (r) => <span className="font-mono text-xs text-[#84918D]">{r.checkOutTime ?? "—"}</span>,
    },
    {
      key: "hours",
      header: "Working Hours",
      render: (r) => <span className="font-mono text-xs font-medium text-[#202C2B]">{r.workingHours}</span>,
    },
    {
      key: "status",
      header: "Status",
      render: (r) => <StatusBadge status={r.status} />,
    },
    {
      key: "actions",
      header: "Correction",
      className: "text-right",
      render: (r) => (
        <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => openCorrection(r)}>
          <Edit3 className="h-3.5 w-3.5" />
          Correct
        </Button>
      ),
    },
  ];

  const handleExport = () => {
    exportRowsToCsv(
      "staff-attendance-report.csv",
      ["Staff Name", "Role", "Date", "Check-in", "Check-out", "Working Hours", "Status", "Notes"],
      filteredRecords.map((r) => [
        r.staffName,
        r.role,
        r.date,
        r.checkInTime ?? "",
        r.checkOutTime ?? "",
        r.workingHours,
        r.status,
        r.notes ?? "",
      ])
    );
    toast.success(`Exported ${filteredRecords.length} staff attendance records`);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard title="Present Today" value={presentToday} icon={UserCheck} accent />
        <KpiCard title="Late Arrivals Today" value={lateToday} icon={AlertTriangle} />
        <KpiCard title="Absent Today" value={absentToday} icon={UserX} />
        <KpiCard title="Avg Shift Duration" value="8h 35m" subtitle="Manual desk logs" icon={Clock} />
      </div>

      {/* Today's Live Floor Roster */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Today&apos;s Staff Shift Check-in / Check-out (11 Dec 2026)</CardTitle>
          <CardDescription>Manual front-desk clock-in and clock-out controls</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            {scopedStaff.map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-[#E4EAE5] bg-[#EEF2EA] p-3.5"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-semibold text-[#202C2B] truncate">{s.name}</p>
                    <StatusBadge status={s.attendanceToday} />
                  </div>
                  <p className="mt-0.5 text-[11px] text-[#84918D]">{s.role} · {s.shift}</p>
                  <p className="mt-0.5 font-mono text-[11px] text-[#202C2B]">
                    In: {s.checkInTime ?? "—"} · Out: {s.checkOutTime ?? "—"}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant={s.attendanceToday === "Checked In" ? "outline" : "default"}
                  onClick={() => {
                    toggleStaffAttendance(s.id);
                    toast.success(
                      `${s.name} ${s.attendanceToday === "Checked In" ? "checked out" : "checked in"}`
                    );
                  }}
                >
                  {s.attendanceToday === "Checked In" ? "Check Out" : "Check In"}
                </Button>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Filters + History */}
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="w-44">
              <SelectField
                value={staffFilter}
                onChange={(e) => setStaffFilter(e.target.value)}
                options={[
                  { label: "All Staff Members", value: "All" },
                  ...scopedStaff.map((s) => ({ label: s.name, value: s.id })),
                ]}
              />
            </div>
            <div className="w-40">
              <SelectField
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
                options={[
                  { label: "All Dates", value: "All" },
                  { label: "11 Dec 2026", value: "2026-12-11" },
                  { label: "10 Dec 2026", value: "2026-12-10" },
                ]}
              />
            </div>
            <div className="w-36">
              <SelectField
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                options={[
                  { label: "All Statuses", value: "All" },
                  { label: "Present", value: "Present" },
                  { label: "Late", value: "Late" },
                  { label: "Absent", value: "Absent" },
                  { label: "Half Day", value: "Half Day" },
                ]}
              />
            </div>
          </div>
          <Button variant="outline" onClick={handleExport}>
            <Download className="h-4 w-4" />
            Export CSV
          </Button>
        </CardContent>
      </Card>

      <DataTable
        data={filteredRecords}
        columns={columns}
        pageSize={8}
        emptyMessage="No attendance records found for this filter."
      />

      {/* Attendance Correction Modal */}
      <Dialog open={Boolean(editingRec)} onOpenChange={(o) => !o && setEditingRec(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Correct Attendance Record</DialogTitle>
            <DialogDescription>
              Adjust check-in, check-out, or status for {editingRec?.staffName}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveCorrection} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Check-in Time</Label>
                <Input value={corrIn} onChange={(e) => setCorrIn(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Check-out Time</Label>
                <Input value={corrOut} onChange={(e) => setCorrOut(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Working Hours</Label>
                <Input value={corrHours} onChange={(e) => setCorrHours(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Status</Label>
                <SelectField
                  value={corrStatus}
                  onChange={(e) => setCorrStatus(e.target.value as StaffAttendanceRecord["status"])}
                  options={[
                    { label: "Present", value: "Present" },
                    { label: "Late", value: "Late" },
                    { label: "Half Day", value: "Half Day" },
                    { label: "Absent", value: "Absent" },
                    { label: "On Leave", value: "On Leave" },
                  ]}
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Correction Note</Label>
              <Input value={corrNotes} onChange={(e) => setCorrNotes(e.target.value)} placeholder="Reason for manual edit..." />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setEditingRec(null)}>
                Cancel
              </Button>
              <Button type="submit">Save Correction</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
