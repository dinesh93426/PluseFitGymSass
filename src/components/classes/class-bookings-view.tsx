"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowUpCircle,
  Check,
  Download,
  Plus,
  Search,
  UserCheck,
  XCircle,
} from "lucide-react";
import { DataTable, ColumnDef } from "@/components/shared/data-table";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SelectField } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { ClassBooking } from "@/types/gym";
import { formatDate, formatINR } from "@/lib/format";
import { exportRowsToCsv } from "@/components/marketing/marketing-helpers";
import { toast } from "sonner";

export function ClassBookingsView() {
  const { filterByScope } = useTenantContext();
  const classBookings = useGymStore((s) => s.classBookings);
  const classes = useGymStore((s) => s.classes);
  const members = useGymStore((s) => s.members);
  const bookClassWithDetails = useGymStore((s) => s.bookClassWithDetails);
  const updateClassBookingStatus = useGymStore((s) => s.updateClassBookingStatus);
  const promoteFromWaitlist = useGymStore((s) => s.promoteFromWaitlist);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [classFilter, setClassFilter] = useState("All");

  // Member Booking Workflow Modal
  const [bookOpen, setBookOpen] = useState(false);
  const [selectedMemberId, setSelectedMemberId] = useState(members[0]?.id ?? "");
  const [selectedClassId, setSelectedClassId] = useState(classes[0]?.id ?? "");

  const scopedBookings = useMemo(() => filterByScope(classBookings), [filterByScope, classBookings]);
  const scopedClasses = useMemo(() => filterByScope(classes), [filterByScope, classes]);
  const scopedMembers = useMemo(() => filterByScope(members), [filterByScope, members]);

  const filteredBookings = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedBookings.filter((b) => {
      if (statusFilter !== "All" && b.status !== statusFilter) return false;
      if (classFilter !== "All" && b.classId !== classFilter) return false;
      if (
        q &&
        !b.memberName.toLowerCase().includes(q) &&
        !b.bookingCode.toLowerCase().includes(q) &&
        !b.className.toLowerCase().includes(q) &&
        !b.trainerName.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [scopedBookings, search, statusFilter, classFilter]);

  const chosenMember = scopedMembers.find((m) => m.id === selectedMemberId) ?? scopedMembers[0];
  const chosenClass = scopedClasses.find((c) => c.id === selectedClassId) ?? scopedClasses[0];

  const eligibilityCheck = useMemo(() => {
    if (!chosenMember || !chosenClass) return { ok: false, note: "Select member & class" };
    if (chosenClass.bookedMemberIds.includes(chosenMember.id) || chosenClass.waitlistMemberIds.includes(chosenMember.id)) {
      return { ok: false, note: "Already registered in this session (duplicate blocked)" };
    }
    if (chosenClass.membershipEligibleOnly && chosenMember.status === "Expired") {
      return { ok: false, note: "Membership expired — renew required before booking" };
    }
    const spotsLeft = Math.max(0, chosenClass.capacity - chosenClass.bookedMemberIds.length);
    if (spotsLeft === 0) {
      return {
        ok: true,
        waitlist: true,
        note: `Class full (${chosenClass.capacity}/${chosenClass.capacity}). Waitlist spot #${chosenClass.waitlistMemberIds.length + 1} available.`,
      };
    }
    return {
      ok: true,
      waitlist: false,
      note: `Eligible (${chosenMember.status}) · ${spotsLeft} of ${chosenClass.capacity} slots available`,
    };
  }, [chosenMember, chosenClass]);

  const columns: ColumnDef<ClassBooking>[] = [
    {
      key: "code",
      header: "Booking ID",
      render: (b) => <span className="font-mono text-xs font-semibold text-[#202C2B]">{b.bookingCode}</span>,
    },
    {
      key: "member",
      header: "Member",
      sortable: true,
      sortValue: (b) => b.memberName,
      render: (b) => (
        <Link href={`/members/${b.memberId}`} className="font-medium text-[#202C2B] hover:text-[#075B55]">
          {b.memberName}
        </Link>
      ),
    },
    {
      key: "class",
      header: "Class & Trainer",
      render: (b) => (
        <div>
          <p className="text-xs font-medium text-[#202C2B]">{b.className}</p>
          <p className="text-[11px] text-[#84918D]">{b.trainerName}</p>
        </div>
      ),
    },
    {
      key: "sessionDate",
      header: "Session Date",
      sortable: true,
      sortValue: (b) => b.sessionDate,
      render: (b) => <span className="text-xs text-[#202C2B]">{formatDate(b.sessionDate)}</span>,
    },
    {
      key: "bookingDate",
      header: "Booked On",
      render: (b) => <span className="text-xs text-[#84918D]">{formatDate(b.bookingDate)}</span>,
    },
    {
      key: "status",
      header: "Booking Status",
      render: (b) => (
        <div className="flex items-center gap-1.5">
          <StatusBadge status={b.status} />
          {b.status === "Waitlisted" && b.waitlistPosition ? (
            <span className="font-mono text-[10px] text-[#84918D]">#{b.waitlistPosition}</span>
          ) : null}
        </div>
      ),
    },
    {
      key: "payment",
      header: "Payment",
      render: (b) => (
        <div>
          <StatusBadge status={b.paymentStatus} />
          {b.amountInr > 0 ? <span className="ml-1 font-mono text-[11px]">{formatINR(b.amountInr)}</span> : null}
        </div>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      className: "text-right",
      render: (b) => (
        <div className="flex items-center justify-end gap-1">
          {b.status === "Pending" && (
            <Button
              size="sm"
              variant="outline"
              className="h-7 px-2 text-xs"
              onClick={() => {
                updateClassBookingStatus(b.id, "Confirmed");
                toast.success(`Confirmed booking ${b.bookingCode}`);
              }}
            >
              <Check className="h-3 w-3 text-[#27845C]" />
              Confirm
            </Button>
          )}
          {b.status === "Waitlisted" && (
            <Button
              size="sm"
              variant="outline"
              className="h-7 px-2 text-xs"
              onClick={() => {
                promoteFromWaitlist(b.id);
                toast.success(`Promoted ${b.memberName} from waitlist to Confirmed!`);
              }}
            >
              <ArrowUpCircle className="h-3 w-3 text-[#075B55]" />
              Promote
            </Button>
          )}
          {(b.status === "Confirmed" || b.status === "Pending" || b.status === "Waitlisted") && (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs text-[#D96C6C]"
              onClick={() => {
                updateClassBookingStatus(b.id, "Cancelled");
                toast.info(`Cancelled ${b.bookingCode} (waitlist auto-promoted if eligible)`);
              }}
            >
              <XCircle className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      ),
    },
  ];

  const handleConfirmBooking = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chosenMember || !chosenClass) return;
    const res = bookClassWithDetails(chosenClass.id, chosenMember.id);
    if (!res.ok) {
      toast.error(res.message);
      return;
    }
    toast.success(res.message);
    setBookOpen(false);
  };

  const handleExport = () => {
    exportRowsToCsv(
      "class-bookings-demo.csv",
      ["Booking ID", "Member", "Class", "Trainer", "Session Date", "Booked On", "Status", "Payment"],
      filteredBookings.map((b) => [
        b.bookingCode,
        b.memberName,
        b.className,
        b.trainerName,
        b.sessionDate,
        b.bookingDate,
        b.status,
        b.paymentStatus,
      ])
    );
    toast.success(`Exported ${filteredBookings.length} class bookings`);
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex flex-1 flex-wrap items-center gap-2.5 min-w-[260px]">
            <div className="relative w-full sm:w-60">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#A3ADA8]" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search booking ID, member, class..."
                className="pl-9"
              />
            </div>
            <div className="w-44">
              <SelectField
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                options={[
                  { label: "All Classes", value: "All" },
                  ...scopedClasses.map((c) => ({ label: c.title, value: c.id })),
                ]}
              />
            </div>
            <div className="w-40">
              <SelectField
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                options={[
                  { label: "All Statuses", value: "All" },
                  { label: "Confirmed", value: "Confirmed" },
                  { label: "Pending", value: "Pending" },
                  { label: "Waitlisted", value: "Waitlisted" },
                  { label: "Attended", value: "Attended" },
                  { label: "No-show", value: "No-show" },
                  { label: "Cancelled", value: "Cancelled" },
                ]}
              />
            </div>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={handleExport}>
              <Download className="h-4 w-4" />
              Export CSV
            </Button>
            <Button onClick={() => setBookOpen(true)}>
              <Plus className="h-4 w-4" />
              Book Member
            </Button>
          </div>
        </CardContent>
      </Card>

      <DataTable
        data={filteredBookings}
        columns={columns}
        pageSize={8}
        emptyMessage="No class bookings match your filters."
      />

      {/* Member Booking Workflow Dialog */}
      <Dialog open={bookOpen} onOpenChange={setBookOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <UserCheck className="h-4 w-4 text-[#075B55]" />
              Member Class Booking Workflow
            </DialogTitle>
            <DialogDescription>
              Verifies membership eligibility, duplicate reservations, and waitlist capacity automatically.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleConfirmBooking} className="space-y-4 text-xs">
            <div className="space-y-1">
              <Label>1. Select Member</Label>
              <SelectField
                value={chosenMember?.id ?? ""}
                onChange={(e) => setSelectedMemberId(e.target.value)}
                options={scopedMembers.map((m) => ({
                  label: `${m.fullName} (${m.currentPlanName} · ${m.status})`,
                  value: m.id,
                }))}
              />
            </div>
            <div className="space-y-1">
              <Label>2. Select Class &amp; Session</Label>
              <SelectField
                value={chosenClass?.id ?? ""}
                onChange={(e) => setSelectedClassId(e.target.value)}
                options={scopedClasses.map((c) => ({
                  label: `${c.title} — ${c.dayOfWeek} ${c.startTime} (${c.bookedMemberIds.length}/${c.capacity})`,
                  value: c.id,
                }))}
              />
            </div>

            {chosenClass ? (
              <div className="rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-3 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#202C2B]">{chosenClass.title}</span>
                  <Badge variant="default">
                    {chosenClass.isPaid ? formatINR(chosenClass.priceInr ?? 0) : "Included in Plan"}
                  </Badge>
                </div>
                <p className="text-[#84918D]">
                  Coach {chosenClass.trainerName} · {chosenClass.studioRoom} · {chosenClass.durationMin} mins
                </p>
              </div>
            ) : null}

            <div
              className={`rounded-lg border p-3 ${
                !eligibilityCheck.ok
                  ? "border-[#D96C6C] bg-[#F9EBEB] text-[#D96C6C]"
                  : eligibilityCheck.waitlist
                    ? "border-[#A8D5C8] bg-[#E8F3EF] text-[#075B55]"
                    : "border-[#A7F3D0] bg-[#E8F3EF] text-[#065F46]"
              }`}
            >
              <p className="font-semibold">3. Eligibility &amp; Capacity Check</p>
              <p className="mt-0.5">{eligibilityCheck.note}</p>
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setBookOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={!eligibilityCheck.ok}>
                {eligibilityCheck.waitlist ? "Join Waitlist" : "Confirm Booking"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
