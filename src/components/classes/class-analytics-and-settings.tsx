"use client";

import React, { useMemo, useState } from "react";
import { BarChart3, CheckCircle2, IndianRupee, Save, Users, XCircle } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { KpiCard } from "@/components/shared/kpi-card";
import { ChartCard } from "@/components/shared/chart-card";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { SelectField } from "@/components/ui/select";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { formatINR } from "@/lib/format";
import { toast } from "sonner";

const BOOKING_TREND_DATA = [
  { week: "Wk 1", bookings: 124, attended: 108, cancelled: 9 },
  { week: "Wk 2", bookings: 142, attended: 126, cancelled: 8 },
  { week: "Wk 3", bookings: 158, attended: 139, cancelled: 11 },
  { week: "Wk 4", bookings: 176, attended: 156, cancelled: 10 },
];

export function ClassAnalyticsView() {
  const { activeGymId, gymBranches, activeBranchId } = useTenantContext();
  const classes = useGymStore((s) => s.classes);
  const classBookings = useGymStore((s) => s.classBookings);

  const [branchFilter, setBranchFilter] = useState(activeBranchId);
  const [dateRange, setDateRange] = useState("30d");

  const stats = useMemo(() => {
    const scale = dateRange === "7d" ? 0.3 : dateRange === "90d" ? 2.5 : 1;
    const scopedCls = classes.filter(
      (c) =>
        (c.gymId === activeGymId || activeGymId === "gym-2") &&
        (branchFilter === "all" || c.branchId === branchFilter)
    );
    const scopedBk = classBookings.filter(
      (b) =>
        (b.gymId === activeGymId || activeGymId === "gym-2") &&
        (branchFilter === "all" || b.branchId === branchFilter)
    );

    const totalBk = scopedBk.length || 1;
    const attended = scopedBk.filter((b) => b.status === "Attended").length;
    const cancelled = scopedBk.filter((b) => b.status === "Cancelled").length;
    const noShow = scopedBk.filter((b) => b.status === "No-show").length;

    const totalCap = scopedCls.reduce((s, c) => s + c.capacity, 0) || 1;
    const totalFilled = scopedCls.reduce((s, c) => s + c.bookedMemberIds.length, 0);

    const revenueByClass = scopedCls.map((c) => ({
      name: c.title.length > 16 ? `${c.title.slice(0, 14)}…` : c.title,
      revenue: Math.round((c.isPaid ? (c.priceInr ?? 399) * c.bookedMemberIds.length : 0) * scale),
      utilizationPct: Math.round((c.bookedMemberIds.length / c.capacity) * 100),
    }));

    const totalRevenue = revenueByClass.reduce((s, r) => s + r.revenue, 0);

    return {
      attendanceRate: Math.round((attended / totalBk) * 100) || 84,
      cancellationRate: Math.round((cancelled / totalBk) * 100),
      noShowRate: Math.round((noShow / totalBk) * 100),
      capacityUtilization: Math.round((totalFilled / totalCap) * 100),
      totalRevenue,
      revenueByClass,
    };
  }, [classes, classBookings, activeGymId, branchFilter, dateRange]);

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex items-center gap-2">
            <Badge variant="warning">Demo Analytics Data</Badge>
            <span className="text-xs text-[#84918D]">
              Class utilization, attendance, no-show, and revenue metrics are simulated from local prototype data.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-44">
              <SelectField
                value={branchFilter}
                onChange={(e) => setBranchFilter(e.target.value)}
                options={[
                  { label: "All Branches", value: "all" },
                  ...gymBranches.map((b) => ({ label: b.name, value: b.id })),
                ]}
              />
            </div>
            <div className="w-36">
              <SelectField
                value={dateRange}
                onChange={(e) => setDateRange(e.target.value)}
                options={[
                  { label: "Last 7 Days", value: "7d" },
                  { label: "Last 30 Days", value: "30d" },
                  { label: "Last 90 Days", value: "90d" },
                ]}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard title="Capacity Utilization (Demo)" value={`${stats.capacityUtilization}%`} icon={Users} accent />
        <KpiCard title="Class Attendance Rate (Demo)" value={`${stats.attendanceRate}%`} icon={CheckCircle2} />
        <KpiCard
          title="Cancel / No-Show (Demo)"
          value={`${stats.cancellationRate}% / ${stats.noShowRate}%`}
          icon={XCircle}
        />
        <KpiCard title="Paid Class Revenue (Demo)" value={formatINR(stats.totalRevenue)} icon={IndianRupee} />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ChartCard
          title="Weekly Booking & Attendance Trends (Demo)"
          description="Total reservations vs attended & cancelled sessions"
        >
          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={BOOKING_TREND_DATA} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E4EAE5" vertical={false} />
                <XAxis dataKey="week" tick={{ fontSize: 12, fill: "#84918D" }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 12, fill: "#84918D" }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ borderRadius: "8px", border: "1px solid #E4EAE5", fontSize: "12px" }} />
                <Line type="monotone" dataKey="bookings" name="Bookings" stroke="#075B55" strokeWidth={2.5} />
                <Line type="monotone" dataKey="attended" name="Attended" stroke="#27845C" strokeWidth={2} />
                <Line type="monotone" dataKey="cancelled" name="Cancelled" stroke="#D96C6C" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        <ChartCard
          title="Class Utilization % by Session (Demo)"
          description="Seat fill percentage across scheduled group classes"
        >
          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.revenueByClass} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E4EAE5" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 10, fill: "#84918D" }} axisLine={false} tickLine={false} />
                <YAxis unit="%" tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ borderRadius: "8px", border: "1px solid #E4EAE5", fontSize: "12px" }} />
                <Bar dataKey="utilizationPct" name="Utilization %" fill="#075B55" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
      </div>
    </div>
  );
}

export function ClassSettingsView() {
  const classSettings = useGymStore((s) => s.classSettings);
  const updateClassSettings = useGymStore((s) => s.updateClassSettings);

  const [form, setForm] = useState(classSettings);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    updateClassSettings(form);
    toast.success("Class & booking policies updated locally");
  };

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <BarChart3 className="h-4 w-4 text-[#075B55]" />
              Scheduling &amp; Booking Rules
            </CardTitle>
            <CardDescription>Default class duration, booking windows, and member caps</CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label>Default Class Duration (Min)</Label>
              <Input
                type="number"
                value={form.defaultDurationMin}
                onChange={(e) => setForm({ ...form, defaultDurationMin: Number(e.target.value) || 45 })}
              />
            </div>
            <div className="space-y-1">
              <Label>Booking Opens (Hours Before)</Label>
              <Input
                type="number"
                value={form.bookingOpenHoursBefore}
                onChange={(e) => setForm({ ...form, bookingOpenHoursBefore: Number(e.target.value) || 48 })}
              />
            </div>
            <div className="space-y-1">
              <Label>Cancellation Deadline (Hours)</Label>
              <Input
                type="number"
                value={form.cancellationDeadlineHours}
                onChange={(e) => setForm({ ...form, cancellationDeadlineHours: Number(e.target.value) || 4 })}
              />
            </div>
            <div className="space-y-1">
              <Label>Max Active Bookings / Member</Label>
              <Input
                type="number"
                value={form.maxBookingsPerMember}
                onChange={(e) => setForm({ ...form, maxBookingsPerMember: Number(e.target.value) || 5 })}
              />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label>No-show Policy</Label>
              <Input
                value={form.noShowPenaltyPolicy}
                onChange={(e) => setForm({ ...form, noShowPenaltyPolicy: e.target.value })}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Waitlist &amp; Notification Preferences (Demo)</CardTitle>
            <CardDescription>Automated waitlist promotion &amp; simulated desk alerts</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1">
              <Label>Default Waitlist Capacity</Label>
              <Input
                type="number"
                value={form.defaultWaitlistCapacity}
                onChange={(e) => setForm({ ...form, defaultWaitlistCapacity: Number(e.target.value) || 5 })}
              />
            </div>
            <div className="flex items-center justify-between rounded-lg border border-[#E4EAE5] p-3">
              <div>
                <p className="text-xs font-semibold text-[#202C2B]">Enable Waitlist Registration</p>
                <p className="text-[11px] text-[#84918D]">Allow members to queue when classes reach max capacity</p>
              </div>
              <Switch
                checked={form.enableWaitlist}
                onCheckedChange={(v) => setForm({ ...form, enableWaitlist: v })}
              />
            </div>
            <div className="flex items-center justify-between rounded-lg border border-[#E4EAE5] p-3">
              <div>
                <p className="text-xs font-semibold text-[#202C2B]">Auto-Promote Waitlist on Cancellation</p>
                <p className="text-[11px] text-[#84918D]">Promote first waitlisted member when a confirmed spot opens</p>
              </div>
              <Switch
                checked={form.autoPromoteWaitlist}
                onCheckedChange={(v) => setForm({ ...form, autoPromoteWaitlist: v })}
              />
            </div>
            <div className="flex items-center justify-between rounded-lg border border-[#E4EAE5] p-3">
              <div>
                <p className="text-xs font-semibold text-[#202C2B]">Simulated Booking Confirmation Alerts</p>
                <p className="text-[11px] text-[#84918D]">Live notifications connect via backend integration</p>
              </div>
              <Switch
                checked={form.notifyBookingConfirmDemo}
                onCheckedChange={(v) => setForm({ ...form, notifyBookingConfirmDemo: v })}
              />
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="flex justify-end">
        <Button type="submit">
          <Save className="h-4 w-4" />
          Save Class Settings
        </Button>
      </div>
    </form>
  );
}
