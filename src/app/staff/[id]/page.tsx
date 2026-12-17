"use client";

import React, { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  Award,
  Calendar,
  Clock,
  Dumbbell,
  Edit3,
  IndianRupee,
  Mail,
  MapPin,
  Phone,
  Power,
  Users,
} from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { KpiCard } from "@/components/shared/kpi-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { StaffForm } from "@/components/team/staff-form";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { mapStaff, mapTrainer } from "@/lib/backend-mappers";
import { formatDate, formatINR, getInitials } from "@/lib/format";
import { staffService } from "@/services/staff.service";
import { trainersService } from "@/services/trainers.service";
import { toast } from "sonner";

function StaffProfileContent() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? "";

  const { activeGymId, getBranchName } = useTenantContext();
  const staff = useGymStore((s) => s.staff);
  const trainers = useGymStore((s) => s.trainers);
  const members = useGymStore((s) => s.members);
  const payroll = useGymStore((s) => s.payroll);
  const staffAttendance = useGymStore((s) => s.staffAttendance);
  const trainerSessions = useGymStore((s) => s.trainerSessions);

  const [editOpen, setEditOpen] = useState(false);
  const [isSavingStatus, setIsSavingStatus] = useState(false);

  const staffMember = useMemo(() => staff.find((s) => s.id === id) ?? null, [staff, id]);
  const trainer = useMemo(() => trainers.find((t) => t.id === id) ?? null, [trainers, id]);

  const person = staffMember ?? trainer;
  const handleToggleStatus = async () => {
    setIsSavingStatus(true);
    try {
      if (trainer) {
        const status = trainer.status === "Active" ? "INACTIVE" : "ACTIVE";
        const record = await trainersService.update(trainer.id, { status });
        const savedTrainer = mapTrainer(record, activeGymId);
        useGymStore.setState((state) => ({
          trainers: state.trainers.map((item) => (item.id === savedTrainer.id ? savedTrainer : item)),
        }));
        toast.success(`${trainer.name} marked ${status === "ACTIVE" ? "Active" : "Inactive"}`);
      } else if (staffMember) {
        const isActive = staffMember.employmentStatus === "Active";
        const record = isActive
          ? await staffService.deactivate(staffMember.id)
          : await staffService.activate(staffMember.id);
        const savedStaff = mapStaff(record, activeGymId);
        useGymStore.setState((state) => ({
          staff: state.staff.map((item) => (item.id === savedStaff.id ? savedStaff : item)),
        }));
        toast.success(`${staffMember.name} marked ${isActive ? "Inactive" : "Active"}`);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update status.");
    } finally {
      setIsSavingStatus(false);
    }
  };

  const assignedMembers = useMemo(
    () => (trainer ? members.filter((m) => m.assignedTrainerId === trainer.id) : []),
    [trainer, members]
  );

  const personSessions = useMemo(
    () => (trainer ? trainerSessions.filter((s) => s.trainerId === trainer.id) : []),
    [trainer, trainerSessions]
  );

  const personAttendance = useMemo(
    () => staffAttendance.filter((a) => a.staffId === id || a.staffName === person?.name),
    [staffAttendance, id, person]
  );

  const personPayroll = useMemo(
    () => payroll.filter((p) => p.employeeId === id || p.employeeName === person?.name),
    [payroll, id, person]
  );

  if (!person) {
    return (
      <div className="space-y-4">
        <Link href="/staff">
          <Button variant="outline" size="sm">
            <ArrowLeft className="h-4 w-4" />
            Back to Staff Directory
          </Button>
        </Link>
        <Card>
          <CardContent className="py-16 text-center text-sm text-[#84918D]">
            Staff or trainer record not found.
          </CardContent>
        </Card>
      </div>
    );
  }

  const isTrainer = Boolean(trainer);
  const displayRole = trainer ? trainer.specialty : staffMember?.role ?? "Staff";
  const displayStatus = trainer ? trainer.status : staffMember?.employmentStatus ?? "Active";
  const isActive = displayStatus === "Active";
  const branchName = getBranchName(person.branchId);

  const sessionRevenue = trainer
    ? trainer.monthlySessionsCompleted * (trainer.sessionFeeInr ?? 800)
    : 0;
  const commissionEarned = trainer
    ? Math.round((sessionRevenue * trainer.commissionPct) / 100)
    : 0;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <Link href={isTrainer ? "/trainers" : "/staff"}>
          <Button variant="ghost" size="sm">
            <ArrowLeft className="h-4 w-4" />
            {isTrainer ? "Back to Trainers" : "Back to Staff"}
          </Button>
        </Link>
      </div>

      <PageHeader
        title={person.name}
        description={`${person.employeeCode ?? person.id.toUpperCase()} · ${displayRole} · ${branchName}`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={() => void handleToggleStatus()}
              disabled={isSavingStatus}
            >
              <Power className="h-4 w-4" />
              {isSavingStatus ? "Saving..." : isActive ? "Deactivate" : "Activate"}
            </Button>
            {staffMember ? (
              <Button onClick={() => setEditOpen(true)}>
                <Edit3 className="h-4 w-4" />
                Edit Profile
              </Button>
            ) : (
              <Link href="/trainers">
                <Button>
                  <Calendar className="h-4 w-4" />
                  Open Trainer Schedule
                </Button>
              </Link>
            )}
          </div>
        }
      />

      {/* Profile Header Card */}
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#202C2B] text-base font-bold text-white">
              {getInitials(person.name)}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-bold text-[#202C2B]">{person.name}</h2>
                <StatusBadge status={displayStatus} />
                <Badge variant="neutral">{isTrainer ? "Trainer" : staffMember?.department ?? "Staff"}</Badge>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-4 text-xs text-[#84918D]">
                <span className="flex items-center gap-1">
                  <Phone className="h-3.5 w-3.5" />
                  {person.phone}
                </span>
                <span className="flex items-center gap-1">
                  <Mail className="h-3.5 w-3.5" />
                  {person.email}
                </span>
                <span className="flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5" />
                  {branchName}
                </span>
              </div>
            </div>
          </div>
          {trainer ? (
            <div className="flex flex-wrap gap-1.5">
              {(trainer.specializations ?? [trainer.specialty]).map((sp) => (
                <Badge key={sp} variant="default">
                  {sp}
                </Badge>
              ))}
            </div>
          ) : null}
        </CardContent>
      </Card>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          title={trainer ? "Base Salary (Demo)" : "Base Salary"}
          value={formatINR(person.baseSalary)}
          subtitle={person.paymentFrequency ?? "Monthly"}
          icon={IndianRupee}
          accent
        />
        <KpiCard
          title={trainer ? "Monthly PT Sessions" : "Attendance Logs"}
          value={trainer ? trainer.monthlySessionsCompleted : personAttendance.length}
          icon={trainer ? Dumbbell : Clock}
        />
        <KpiCard
          title={trainer ? "Assigned Members" : "Commission Eligible"}
          value={trainer ? `${assignedMembers.length} (${trainer.activeClients} PT)` : staffMember?.commissionEligible ? "Yes" : "No"}
          icon={Users}
        />
        <KpiCard
          title={trainer ? "Commission Earned (Demo)" : "Rating / Experience"}
          value={trainer ? formatINR(commissionEarned) : "4.8 / 5"}
          subtitle={trainer ? `${trainer.commissionPct}% rate` : `Joined ${formatDate(staffMember?.joinDate ?? "")}`}
          icon={Award}
        />
      </div>

      {/* Detailed Tabs */}
      <Tabs defaultValue="overview" className="space-y-4">
        <TabsList className="flex flex-wrap h-auto gap-1">
          <TabsTrigger value="overview">Personal &amp; Employment</TabsTrigger>
          <TabsTrigger value="attendance">Attendance History (Demo) ({personAttendance.length})</TabsTrigger>
          <TabsTrigger value="members">Assigned Members ({assignedMembers.length})</TabsTrigger>
          <TabsTrigger value="sessions">Training Sessions (Demo) ({personSessions.length})</TabsTrigger>
          <TabsTrigger value="payroll">Payroll &amp; Commissions ({personPayroll.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="overview">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-sm font-semibold">Personal Information (Demo fields)</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#84918D]">Date of Birth</span>
                  <span className="font-medium text-[#202C2B]">{formatDate(person.dateOfBirth ?? "1994-05-12")}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#84918D]">Gender</span>
                  <span className="font-medium text-[#202C2B]">{person.gender ?? "Not specified"}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#84918D]">Address</span>
                  <span className="font-medium text-[#202C2B]">{person.address ?? branchName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#84918D]">Emergency Contact</span>
                  <span className="font-mono font-medium text-[#202C2B]">{person.emergencyContact ?? "On file"}</span>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-sm font-semibold">Employment &amp; Salary</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#84918D]">Employment Type</span>
                  <span className="font-medium text-[#202C2B]">{person.employmentType ?? "Full-time"}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#84918D]">Reporting Manager (Demo)</span>
                  <span className="font-medium text-[#202C2B]">{person.reportingManager ?? "Branch Director"}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#84918D]">Joining Date</span>
                  <span className="font-medium text-[#202C2B]">
                    {formatDate(trainer ? trainer.joiningDate ?? "2023-06-01" : staffMember?.joinDate ?? "")}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#84918D]">Masked Demo Bank Ref</span>
                  <span className="font-mono font-medium text-[#202C2B]">
                    {person.maskedBankAccount ?? "HDFC Bank •••• 0000"}
                  </span>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="attendance">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-semibold">Attendance History</CardTitle>
              <CardDescription>Staff attendance is demo-only and is not saved to the database.</CardDescription>
            </CardHeader>
            <CardContent>
              {personAttendance.length === 0 ? (
                <p className="py-8 text-center text-xs text-[#84918D]">
                  No attendance logs recorded yet for this employee.
                </p>
              ) : (
                <div className="divide-y divide-[#E4EAE5] text-xs">
                  {personAttendance.map((a) => (
                    <div key={a.id} className="flex items-center justify-between py-2.5">
                      <div>
                        <p className="font-medium text-[#202C2B]">{formatDate(a.date)}</p>
                        <p className="font-mono text-[#84918D]">
                          In: {a.checkInTime ?? "—"} · Out: {a.checkOutTime ?? "—"} · {a.workingHours}
                        </p>
                      </div>
                      <StatusBadge status={a.status} />
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="members">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-semibold">Assigned Members</CardTitle>
            </CardHeader>
            <CardContent>
              {assignedMembers.length === 0 ? (
                <p className="py-8 text-center text-xs text-[#84918D]">
                  No members currently assigned to this profile.
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {assignedMembers.map((m) => (
                    <Link
                      key={m.id}
                      href={`/members/${m.id}`}
                      className="flex items-center justify-between rounded-lg border border-[#E4EAE5] p-3 text-xs hover:bg-[#EEF2EA]"
                    >
                      <div>
                        <p className="font-semibold text-[#202C2B]">{m.fullName}</p>
                        <p className="text-[#84918D]">{m.currentPlanName}</p>
                      </div>
                      <StatusBadge status={m.status} />
                    </Link>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="sessions">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-semibold">Personal Training Sessions &amp; Activity (Demo)</CardTitle>
            </CardHeader>
            <CardContent>
              {personSessions.length === 0 ? (
                <p className="py-8 text-center text-xs text-[#84918D]">
                  No scheduled or completed PT sessions for this profile.
                </p>
              ) : (
                <div className="divide-y divide-[#E4EAE5] text-xs">
                  {personSessions.map((s) => (
                    <div key={s.id} className="flex items-center justify-between py-2.5">
                      <div>
                        <p className="font-semibold text-[#202C2B]">
                          {s.memberName} · {s.sessionType}
                        </p>
                        <p className="text-[#84918D]">
                          {formatDate(s.date)} at {s.startTime} ({s.durationMin} mins)
                        </p>
                      </div>
                      <StatusBadge status={s.status} />
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="payroll">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-semibold">Payroll &amp; Commission History (Demo)</CardTitle>
            </CardHeader>
            <CardContent>
              {personPayroll.length === 0 ? (
                <p className="py-8 text-center text-xs text-[#84918D]">
                  No demo payroll records found for this profile yet.
                </p>
              ) : (
                <div className="divide-y divide-[#E4EAE5] text-xs">
                  {personPayroll.map((p) => (
                    <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                      <div>
                        <p className="font-semibold text-[#202C2B]">{p.month}</p>
                        <p className="text-[#84918D]">
                          Basic {formatINR(p.baseSalary)} + Comm {formatINR(p.ptCommission)} - Ded {formatINR(p.deductions)}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-bold text-[#075B55] tabular-nums">{formatINR(p.netPay)}</span>
                        <StatusBadge status={p.status} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {staffMember ? (
        <Dialog open={editOpen} onOpenChange={setEditOpen}>
          <DialogContent className="max-w-4xl max-h-[88vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Edit Staff Member</DialogTitle>
              <DialogDescription>
                Update database-backed staff fields. Demo-only fields are marked in the form.
              </DialogDescription>
            </DialogHeader>
            <StaffForm
              key={staffMember.id}
              initialStaff={staffMember}
              onSuccess={() => setEditOpen(false)}
              onCancel={() => setEditOpen(false)}
            />
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}

export default function StaffProfilePage() {
  return (
    <Suspense fallback={<div className="p-6 text-xs text-[#84918D]">Loading staff profile...</div>}>
      <StaffProfileContent />
    </Suspense>
  );
}
