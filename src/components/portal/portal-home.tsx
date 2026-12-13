"use client";

import React, { useMemo } from "react";
import {
  Activity,
  Bell,
  CalendarDays,
  CreditCard,
  Dumbbell,
  IdCard,
  Scale,
  Target,
  UserCheck,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/shared/status-badge";
import { useGymStore } from "@/store/useGymStore";
import { Member } from "@/types/gym";
import { formatDate, formatINR, getInitials } from "@/lib/format";
import { PortalTab } from "./portal-shell";

interface PortalHomeProps {
  member: Member;
  onNavigate: (tab: PortalTab) => void;
}

export function PortalHome({ member, onNavigate }: PortalHomeProps) {
  const workoutPlans = useGymStore((s) => s.workoutPlans);
  const classBookings = useGymStore((s) => s.classBookings);
  const memberNotifItems = useGymStore((s) => s.memberNotifItems);
  const payments = useGymStore((s) => s.payments);

  const daysRemaining = useMemo(() => {
    const diff = new Date(member.planEndDate).getTime() - new Date("2026-12-11").getTime();
    return Math.max(0, Math.ceil(diff / 86400000));
  }, [member.planEndDate]);

  const activePlan = workoutPlans.find((w) => w.id === member.workoutPlanId) ?? workoutPlans[0];
  const upcomingClasses = classBookings.filter(
    (b) => b.memberId === member.id && (b.status === "Confirmed" || b.status === "Waitlisted")
  );
  const pendingBalance = useMemo(() => {
    const unpaidTx = payments
      .filter((p) => p.memberId === member.id && (p.status === "Pending" || p.status === "Overdue" || p.status === "Partially Paid"))
      .reduce((sum, p) => sum + (p.amount - (p.amountPaid ?? 0)), 0);
    return Math.max(member.pendingDue, unpaidTx);
  }, [payments, member]);

  const recentNotifs = memberNotifItems.filter((n) => n.memberId === member.id).slice(0, 3);
  const weeklyVisits = Math.min(7, Math.max(1, Math.round(member.visitsThisMonth / 3)));

  return (
    <div className="space-y-6">
      {/* Hero Greeting + Membership Card Strip */}
      <Card className="border-[#064943] bg-[#075B55] text-white shadow-[0_6px_18px_rgba(7,91,85,0.14)]">
        <CardContent className="p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#A8D5C8] text-lg font-bold text-[#064943] shadow-xs">
              {getInitials(member.fullName)}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-bold text-white">
                  Namaste, {member.fullName.split(" ")[0]}!
                </h1>
                <StatusBadge status={member.status} />
              </div>
              <p className="mt-1 text-xs text-[#DCECE5]">
                {member.currentPlanName} · Expires <strong className="text-white">{formatDate(member.planEndDate)}</strong> ({daysRemaining} days left)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              className="border-white/20 bg-[#0B7168] text-white hover:bg-[#064943]"
              onClick={() => onNavigate("membership")}
            >
              <IdCard className="h-4 w-4 text-[#A8D5C8]" />
              Membership Card
            </Button>
            <Button
              size="sm"
              className="bg-[#A8D5C8] text-[#064943] hover:bg-[#DCECE5] font-semibold"
              onClick={() => onNavigate("classes")}
            >
              <CalendarDays className="h-4 w-4" />
              Book a Class
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Quick Actions Strip */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
        <button
          type="button"
          onClick={() => onNavigate("membership")}
          className="flex flex-col items-center gap-1.5 rounded-2xl border border-[#E4EAE5] bg-white p-3.5 text-xs font-medium text-[#202C2B] transition-all hover:border-[#075B55] hover:bg-[#E8F3EF]/40 cursor-pointer"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#E8F3EF] text-[#075B55]">
            <IdCard className="h-4 w-4" />
          </span>
          Membership Card
        </button>
        <button
          type="button"
          onClick={() => onNavigate("classes")}
          className="flex flex-col items-center gap-1.5 rounded-2xl border border-[#E4EAE5] bg-white p-3.5 text-xs font-medium text-[#202C2B] transition-all hover:border-[#075B55] hover:bg-[#E8F3EF]/40 cursor-pointer"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#E8F3EF] text-[#075B55]">
            <CalendarDays className="h-4 w-4" />
          </span>
          Book a Class
        </button>
        <button
          type="button"
          onClick={() => onNavigate("fitness")}
          className="flex flex-col items-center gap-1.5 rounded-2xl border border-[#E4EAE5] bg-white p-3.5 text-xs font-medium text-[#202C2B] transition-all hover:border-[#075B55] hover:bg-[#E8F3EF]/40 cursor-pointer"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#E8F3EF] text-[#075B55]">
            <Dumbbell className="h-4 w-4" />
          </span>
          Workout Plan
        </button>
        <button
          type="button"
          onClick={() => onNavigate("progress")}
          className="flex flex-col items-center gap-1.5 rounded-2xl border border-[#E4EAE5] bg-white p-3.5 text-xs font-medium text-[#202C2B] transition-all hover:border-[#075B55] hover:bg-[#E8F3EF]/40 cursor-pointer"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#E8F3EF] text-[#075B55]">
            <Scale className="h-4 w-4" />
          </span>
          Record Progress
        </button>
        <button
          type="button"
          onClick={() => onNavigate("payments")}
          className="col-span-2 sm:col-span-1 flex flex-col items-center gap-1.5 rounded-2xl border border-[#E4EAE5] bg-white p-3.5 text-xs font-medium text-[#202C2B] transition-all hover:border-[#075B55] hover:bg-[#E8F3EF]/40 cursor-pointer"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#E8F3EF] text-[#075B55]">
            <CreditCard className="h-4 w-4" />
          </span>
          Pay Pending Fees
        </button>
      </div>

      {/* Key Metrics */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-[#84918D]">Weekly Attendance</p>
              <p className="mt-1 text-2xl font-bold text-[#202C2B]">{weeklyVisits} visits</p>
              <p className="text-[11px] text-[#84918D]">{member.visitsThisMonth} visits this month</p>
            </div>
            <UserCheck className="h-6 w-6 text-[#075B55]" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-[#84918D]">Current Fitness Goal</p>
              <p className="mt-1 text-lg font-bold text-[#202C2B]">{member.goal}</p>
              <p className="text-[11px] text-[#84918D]">{member.measurements.length} progress logs</p>
            </div>
            <Target className="h-6 w-6 text-[#27845C]" />
          </CardContent>
        </Card>
        <Card className={pendingBalance > 0 ? "border-[#A8D5C8] bg-[#E8F3EF]" : ""}>
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-[#84918D]">Pending Balance</p>
              <p className="mt-1 text-2xl font-bold text-[#202C2B] tabular-nums">{formatINR(pendingBalance)}</p>
              {pendingBalance > 0 ? (
                <button
                  type="button"
                  onClick={() => onNavigate("payments")}
                  className="text-[11px] font-semibold text-[#075B55] hover:underline cursor-pointer"
                >
                  Pay Now (Demo) →
                </button>
              ) : (
                <p className="text-[11px] text-[#27845C]">All dues settled</p>
              )}
            </div>
            <CreditCard className="h-6 w-6 text-[#075B55]" />
          </CardContent>
        </Card>
      </div>

      {/* Today's Workout + Upcoming Classes + Notifications */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm">
              <Dumbbell className="h-4 w-4 text-[#075B55]" />
              Today&apos;s Workout
            </CardTitle>
            <CardDescription>{activePlan?.name ?? "Custom Gym Split"}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {activePlan?.exercises.slice(0, 3).map((ex, i) => (
              <div key={i} className="flex items-center justify-between rounded-lg bg-[#EEF2EA] px-3 py-2">
                <span className="font-medium text-[#202C2B]">{ex.exerciseName}</span>
                <span className="font-mono text-[#84918D]">
                  {ex.sets}×{ex.reps}
                </span>
              </div>
            ))}
            <Button variant="outline" size="sm" className="w-full mt-2" onClick={() => onNavigate("fitness")}>
              Open Workout &amp; Diet
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm">
              <CalendarDays className="h-4 w-4 text-[#075B55]" />
              Upcoming Booked Classes
            </CardTitle>
            <CardDescription>Confirmed &amp; waitlisted sessions</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {upcomingClasses.length === 0 ? (
              <p className="py-4 text-center text-[#84918D]">No upcoming class bookings yet.</p>
            ) : (
              upcomingClasses.slice(0, 3).map((bk) => (
                <div key={bk.id} className="flex items-center justify-between rounded-lg border border-[#E4EAE5] p-2.5">
                  <div>
                    <p className="font-semibold text-[#202C2B]">{bk.className}</p>
                    <p className="text-[11px] text-[#84918D]">
                      {formatDate(bk.sessionDate)} · {bk.trainerName}
                    </p>
                  </div>
                  <StatusBadge status={bk.status} />
                </div>
              ))
            )}
            <Button variant="outline" size="sm" className="w-full mt-2" onClick={() => onNavigate("classes")}>
              Browse Studio Timetable
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm">
              <Bell className="h-4 w-4 text-[#075B55]" />
              Recent Notifications
            </CardTitle>
            <CardDescription>Updates &amp; reminders</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {recentNotifs.length === 0 ? (
              <p className="py-4 text-center text-[#84918D]">All caught up!</p>
            ) : (
              recentNotifs.map((n) => (
                <div key={n.id} className="rounded-lg bg-[#EEF2EA] p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#202C2B]">{n.title}</span>
                    {!n.read ? <Badge variant="default">New</Badge> : null}
                  </div>
                  <p className="mt-0.5 text-[#84918D] line-clamp-2">{n.body}</p>
                </div>
              ))
            )}
            <Button variant="outline" size="sm" className="w-full mt-2" onClick={() => onNavigate("notifications")}>
              <Activity className="h-3.5 w-3.5" />
              Notification Center
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
