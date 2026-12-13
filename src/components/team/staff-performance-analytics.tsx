"use client";

import React, { useMemo, useState } from "react";
import { Award, CheckCircle2, Dumbbell, IndianRupee, Star, Users } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { KpiCard } from "@/components/shared/kpi-card";
import { ChartCard } from "@/components/shared/chart-card";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { SelectField } from "@/components/ui/select";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { formatINR } from "@/lib/format";

export function StaffPerformanceAnalytics() {
  const { activeGymId, gymBranches, activeBranchId } = useTenantContext();
  const trainers = useGymStore((s) => s.trainers);
  const staffAttendance = useGymStore((s) => s.staffAttendance);
  const trainerSessions = useGymStore((s) => s.trainerSessions);

  const [branchFilter, setBranchFilter] = useState(activeBranchId);
  const [dateRange, setDateRange] = useState("30d");

  const metrics = useMemo(() => {
    const scale = dateRange === "7d" ? 0.3 : dateRange === "90d" ? 2.4 : 1;
    const scopedTr = trainers.filter(
      (t) =>
        (t.gymId === activeGymId || activeGymId === "gym-2") &&
        (branchFilter === "all" || t.branchId === branchFilter)
    );
    const scopedSess = trainerSessions.filter(
      (s) =>
        (s.gymId === activeGymId || activeGymId === "gym-2") &&
        (branchFilter === "all" || s.branchId === branchFilter)
    );
    const scopedAtt = staffAttendance.filter(
      (a) =>
        (a.gymId === activeGymId || activeGymId === "gym-2") &&
        (branchFilter === "all" || a.branchId === branchFilter)
    );

    const nonCancelled = scopedSess.filter((s) => s.status !== "Cancelled").length;
    const completed = scopedSess.filter((s) => s.status === "Completed").length;
    const completionRate = nonCancelled ? Math.round((completed / nonCancelled) * 100) : 92;

    const ptRevenue = Math.round(
      scopedTr.reduce((s, t) => s + t.monthlySessionsCompleted * (t.sessionFeeInr ?? 800), 0) * scale
    );
    const avgRating = scopedTr.length
      ? (scopedTr.reduce((s, t) => s + t.rating, 0) / scopedTr.length).toFixed(1)
      : "4.8";

    const presentAtt = scopedAtt.filter((a) => a.status === "Present" || a.status === "Late").length;
    const attPct = scopedAtt.length ? Math.round((presentAtt / scopedAtt.length) * 100) : 91;

    const workloadData = scopedTr.map((t) => ({
      name: t.name.split(" ")[0],
      sessions: Math.round(t.monthlySessionsCompleted * scale),
      utilizationPct: Math.round((t.activeClients / t.maxClients) * 100),
      retentionPct: t.rating >= 4.9 ? 94 : t.rating >= 4.8 ? 89 : 84,
    }));

    return {
      completionRate,
      ptRevenue,
      avgRating,
      attPct,
      workloadData,
      scopedTr,
    };
  }, [trainers, trainerSessions, staffAttendance, activeGymId, branchFilter, dateRange]);

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex items-center gap-2">
            <Badge variant="warning">Demo Performance Data</Badge>
            <span className="text-xs text-[#84918D]">
              Session completion, PT revenue, and retention figures are demo metrics derived from local state.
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
        <KpiCard title="Session Completion (Demo)" value={`${metrics.completionRate}%`} icon={CheckCircle2} />
        <KpiCard title="PT Revenue (Demo)" value={formatINR(metrics.ptRevenue)} icon={IndianRupee} accent />
        <KpiCard title="Staff Attendance (Demo)" value={`${metrics.attPct}%`} icon={Users} />
        <KpiCard title="Feedback Rating (Demo)" value={`${metrics.avgRating} / 5`} icon={Star} />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ChartCard
          title="Trainer Workload & Utilization (Demo)"
          description="PT client capacity utilization (%) & total sessions delivered"
        >
          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={metrics.workloadData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E4EAE5" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 12, fill: "#84918D" }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ borderRadius: "8px", border: "1px solid #E4EAE5", fontSize: "12px" }} />
                <Bar dataKey="sessions" name="PT Sessions" fill="#075B55" radius={[4, 4, 0, 0]} />
                <Bar dataKey="utilizationPct" name="Capacity %" fill="#202C2B" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        <ChartCard
          title="Member Retention by Trainer (Demo)"
          description="Estimated 90-day client retention percentage per coach"
        >
          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={metrics.workloadData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E4EAE5" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 12, fill: "#84918D" }} axisLine={false} tickLine={false} />
                <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ borderRadius: "8px", border: "1px solid #E4EAE5", fontSize: "12px" }} />
                <Bar dataKey="retentionPct" name="Retention %" fill="#27845C" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
      </div>

      {/* Coach Scorecard */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
        {metrics.scopedTr.map((tr) => (
          <Card key={tr.id}>
            <CardContent className="p-4 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#202C2B]">{tr.name}</span>
                <span className="inline-flex items-center gap-1 font-semibold text-[#075B55]">
                  <Award className="h-3.5 w-3.5" />
                  {tr.rating} ★
                </span>
              </div>
              <p className="text-[#84918D]">{tr.specialty}</p>
              <div className="flex items-center justify-between border-t border-[#EEF2EA] pt-2">
                <span className="flex items-center gap-1 text-[#202C2B]">
                  <Dumbbell className="h-3 w-3" />
                  {tr.monthlySessionsCompleted} sessions
                </span>
                <span className="font-semibold text-[#202C2B]">
                  {tr.activeClients}/{tr.maxClients} clients
                </span>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
