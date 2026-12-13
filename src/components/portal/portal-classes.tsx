"use client";

import React, { useMemo, useState } from "react";
import { CalendarDays, Clock, MapPin, Search, XCircle } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select";
import { StatusBadge } from "@/components/shared/status-badge";
import { useGymStore } from "@/store/useGymStore";
import { Member } from "@/types/gym";
import { formatDate, formatINR } from "@/lib/format";
import { CLASS_CATEGORIES } from "@/components/classes/class-form-dialog";
import { toast } from "sonner";

export function PortalClasses({ member }: { member: Member }) {
  const classes = useGymStore((s) => s.classes);
  const classBookings = useGymStore((s) => s.classBookings);
  const branches = useGymStore((s) => s.branches);
  const bookClassWithDetails = useGymStore((s) => s.bookClassWithDetails);
  const updateClassBookingStatus = useGymStore((s) => s.updateClassBookingStatus);

  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState("All");

  const availableClasses = useMemo(() => {
    const q = search.trim().toLowerCase();
    return classes.filter((c) => {
      if (c.gymId !== member.gymId || !(c.isActive ?? true) || c.status === "Cancelled") return false;
      if (catFilter !== "All" && c.category !== catFilter) return false;
      if (q && !c.title.toLowerCase().includes(q) && !c.trainerName.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [classes, member.gymId, catFilter, search]);

  const myBookings = useMemo(
    () => classBookings.filter((b) => b.memberId === member.id),
    [classBookings, member.id]
  );

  const upcomingBookings = myBookings.filter(
    (b) => b.status === "Confirmed" || b.status === "Pending" || b.status === "Waitlisted"
  );
  const pastBookings = myBookings.filter(
    (b) => b.status === "Attended" || b.status === "No-show" || b.status === "Cancelled"
  );

  const getBranch = (id: string) => branches.find((b) => b.id === id)?.name ?? "Main Club";

  return (
    <div className="space-y-6">
      {/* Upcoming Bookings */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Your Upcoming Bookings ({upcomingBookings.length})</CardTitle>
          <CardDescription>Confirmed and waitlisted reservations</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2.5 text-xs">
          {upcomingBookings.length === 0 ? (
            <p className="py-4 text-center text-[#84918D]">No upcoming class bookings. Browse classes below!</p>
          ) : (
            upcomingBookings.map((bk) => (
              <div key={bk.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-[#202C2B]">{bk.className}</span>
                    <StatusBadge status={bk.status} />
                    {bk.status === "Waitlisted" && bk.waitlistPosition ? (
                      <Badge variant="warning">Position #{bk.waitlistPosition}</Badge>
                    ) : null}
                  </div>
                  <p className="mt-0.5 text-[#84918D]">
                    Coach {bk.trainerName} · {formatDate(bk.sessionDate)} · {bk.bookingCode}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  className="text-[#D96C6C] hover:text-[#D96C6C]"
                  onClick={() => {
                    updateClassBookingStatus(bk.id, "Cancelled");
                    toast.info(`Cancelled booking ${bk.bookingCode}`);
                  }}
                >
                  <XCircle className="h-3.5 w-3.5" />
                  Cancel
                </Button>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {/* Browse Classes */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px] sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#A3ADA8]" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search classes or coaches..." className="pl-9" />
          </div>
          <div className="w-48">
            <SelectField
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              options={[
                { label: "All Categories", value: "All" },
                ...CLASS_CATEGORIES.map((c) => ({ label: c, value: c })),
              ]}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {availableClasses.map((cls) => {
            const slotsLeft = Math.max(0, cls.capacity - cls.bookedMemberIds.length);
            const isBooked = cls.bookedMemberIds.includes(member.id);
            const waitIdx = cls.waitlistMemberIds.indexOf(member.id);
            const ineligible = cls.membershipEligibleOnly && member.status === "Expired";

            return (
              <Card key={cls.id}>
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Badge variant="default">{cls.category}</Badge>
                      <Badge variant="neutral">{cls.isPaid ? formatINR(cls.priceInr ?? 0) : "Included"}</Badge>
                    </div>
                    <span className="text-xs font-semibold text-[#202C2B]">
                      {slotsLeft > 0 ? `${slotsLeft} slots left` : "Full (Waitlist)"}
                    </span>
                  </div>
                  <CardTitle className="mt-2 text-base">{cls.title}</CardTitle>
                  <CardDescription>{cls.description || `Coach ${cls.trainerName} · ${cls.studioRoom}`}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 text-xs">
                  <div className="flex flex-wrap gap-3 text-[#84918D]">
                    <span className="inline-flex items-center gap-1">
                      <CalendarDays className="h-3.5 w-3.5 text-[#075B55]" />
                      {cls.dayOfWeek} · {cls.startTime}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" />
                      {cls.durationMin}m
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5" />
                      {getBranch(cls.branchId)}
                    </span>
                  </div>
                  <p className="text-[#202C2B]">
                    Coach: <strong>{cls.trainerName}</strong> ·{" "}
                    {ineligible ? (
                      <span className="text-[#D96C6C]">Active membership required</span>
                    ) : (
                      <span className="text-[#27845C]">Eligible to book</span>
                    )}
                  </p>

                  {isBooked ? (
                    <Badge variant="success">Booked</Badge>
                  ) : waitIdx >= 0 ? (
                    <Badge variant="warning">On Waitlist (#{waitIdx + 1})</Badge>
                  ) : (
                    <Button
                      size="sm"
                      className="w-full"
                      variant={slotsLeft === 0 ? "outline" : "default"}
                      disabled={ineligible || cls.status === "Completed"}
                      onClick={() => {
                        const res = bookClassWithDetails(cls.id, member.id);
                        if (!res.ok) {
                          toast.error(res.message);
                        } else {
                          toast.success(res.message);
                        }
                      }}
                    >
                      {cls.status === "Completed"
                        ? "Session Completed"
                        : slotsLeft === 0
                          ? "Join Waitlist"
                          : "Book Spot"}
                    </Button>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>

      {/* Booking History */}
      {pastBookings.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-semibold">Booking History</CardTitle>
          </CardHeader>
          <CardContent className="divide-y divide-[#E4EAE5] text-xs">
            {pastBookings.map((b) => (
              <div key={b.id} className="flex items-center justify-between py-2.5">
                <div>
                  <p className="font-semibold text-[#202C2B]">{b.className}</p>
                  <p className="text-[#84918D]">
                    {formatDate(b.sessionDate)} · {b.bookingCode}
                  </p>
                </div>
                <StatusBadge status={b.status} />
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
