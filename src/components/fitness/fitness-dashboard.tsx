"use client";

import React, { useMemo } from "react";
import Link from "next/link";
import {
  Activity,
  Award,
  ClipboardCheck,
  ClipboardList,
  Dumbbell,
  Scale,
  Users,
  Utensils,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { KpiCard } from "@/components/shared/kpi-card";
import { ChartCard } from "@/components/shared/chart-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { formatDate } from "@/lib/format";

const GOAL_COLORS = ["#075B55", "#202C2B", "#27845C", "#6D9FC4", "#0B7168", "#D4A72C"];

const ASSESSMENT_TREND = [
  { month: "Jul", assessments: 24, progressReviews: 19 },
  { month: "Aug", assessments: 31, progressReviews: 26 },
  { month: "Sep", assessments: 38, progressReviews: 30 },
  { month: "Oct", assessments: 44, progressReviews: 36 },
  { month: "Nov", assessments: 52, progressReviews: 45 },
  { month: "Dec", assessments: 59, progressReviews: 49 },
];

export function FitnessDashboard() {
  const { activeGymId, filterByScope } = useTenantContext();
  const workoutPlans = useGymStore((s) => s.workoutPlans);
  const workoutAssignments = useGymStore((s) => s.workoutAssignments);
  const dietPlans = useGymStore((s) => s.dietPlans);
  const members = useGymStore((s) => s.members);
  const fitnessAssessments = useGymStore((s) => s.fitnessAssessments);
  const trainers = useGymStore((s) => s.trainers);

  const scopedMembers = useMemo(() => filterByScope(members), [filterByScope, members]);
  const scopedTrainers = useMemo(() => filterByScope(trainers), [filterByScope, trainers]);
  const gymWorkouts = useMemo(
    () => workoutPlans.filter((w) => w.gymId === activeGymId || activeGymId === "gym-2"),
    [workoutPlans, activeGymId]
  );
  const gymAssignments = useMemo(
    () => workoutAssignments.filter((a) => a.gymId === activeGymId || activeGymId === "gym-2"),
    [workoutAssignments, activeGymId]
  );
  const gymDiets = useMemo(
    () => dietPlans.filter((d) => d.gymId === activeGymId || activeGymId === "gym-2"),
    [dietPlans, activeGymId]
  );
  const gymAssessments = useMemo(
    () => fitnessAssessments.filter((f) => f.gymId === activeGymId || activeGymId === "gym-2"),
    [fitnessAssessments, activeGymId]
  );

  const stats = useMemo(() => {
    const activeAssigned = gymAssignments.filter((a) => a.status === "Active").length;
    const trackingProgress = scopedMembers.filter((m) => m.measurements.length > 0).length;
    const trainerAssignments = scopedMembers.filter((m) => Boolean(m.assignedTrainerId)).length;
    return {
      totalWorkouts: gymWorkouts.length,
      activeAssigned,
      totalDiets: gymDiets.length,
      trackingProgress,
      assessmentsCompleted: gymAssessments.length,
      trainerAssignments,
    };
  }, [gymWorkouts, gymAssignments, gymDiets, scopedMembers, gymAssessments]);

  const goalDistribution = useMemo(() => {
    const counts: Record<string, number> = {};
    scopedMembers.forEach((m) => {
      counts[m.goal] = (counts[m.goal] ?? 0) + 1;
    });
    return Object.entries(counts).map(([name, value]) => ({ name, value }));
  }, [scopedMembers]);

  const planDistribution = useMemo(
    () =>
      gymWorkouts.map((w) => ({
        name: w.name.length > 18 ? `${w.name.slice(0, 16)}…` : w.name,
        members: w.assignedMemberCount,
      })),
    [gymWorkouts]
  );

  const membersNeedingReview = useMemo(
    () =>
      scopedMembers
        .filter((m) => m.status === "Active" && m.measurements.length <= 1)
        .slice(0, 5),
    [scopedMembers]
  );

  return (
    <div className="space-y-6">
      {/* 6 KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <KpiCard title="Total Workout Plans" value={stats.totalWorkouts} subtitle="Active templates" icon={ClipboardList} accent />
        <KpiCard title="Active Assigned Plans" value={stats.activeAssigned} subtitle="Ongoing splits" icon={Dumbbell} />
        <KpiCard title="Total Diet Plans" value={stats.totalDiets} subtitle="Indian blueprints" icon={Utensils} />
        <KpiCard title="Tracking Progress" value={stats.trackingProgress} subtitle="With body metrics" icon={Scale} />
        <KpiCard title="Assessments Done" value={stats.assessmentsCompleted} subtitle="Coach evaluations" icon={ClipboardCheck} />
        <KpiCard
          title="Trainer Assignments"
          value={stats.trainerAssignments}
          subtitle={`${scopedTrainers.length} coaches active`}
          icon={Users}
        />
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <ChartCard
          className="lg:col-span-2"
          title="Monthly Assessment & Progress Review Trends (Demo)"
          description="Fitness assessments completed vs follow-up body check-ins"
        >
          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={ASSESSMENT_TREND} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E4EAE5" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 12, fill: "#84918D" }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 12, fill: "#84918D" }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ borderRadius: "8px", border: "1px solid #E4EAE5", fontSize: "12px" }} />
                <Line type="monotone" dataKey="assessments" name="Assessments" stroke="#075B55" strokeWidth={2.5} />
                <Line type="monotone" dataKey="progressReviews" name="Progress Reviews" stroke="#27845C" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        <ChartCard title="Fitness Goal Distribution" description="Member goal mix across active roster">
          <div className="h-[180px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={goalDistribution}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={45}
                  outerRadius={70}
                  paddingAngle={3}
                >
                  {goalDistribution.map((entry, idx) => (
                    <Cell key={entry.name} fill={GOAL_COLORS[idx % GOAL_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip contentStyle={{ borderRadius: "8px", border: "1px solid #E4EAE5", fontSize: "12px" }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 space-y-1 border-t border-[#EEF2EA] pt-2.5 text-xs">
            {goalDistribution.map((g, idx) => (
              <div key={g.name} className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-[#202C2B]">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: GOAL_COLORS[idx % GOAL_COLORS.length] }}
                  />
                  {g.name}
                </span>
                <span className="font-semibold tabular-nums">{g.value}</span>
              </div>
            ))}
          </div>
        </ChartCard>
      </div>

      {/* Plan Distribution + Assigned + Reviews */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <ChartCard title="Workout Plan Adoption" description="Members enrolled per workout template">
          <div className="h-[230px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={planDistribution} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E4EAE5" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 10, fill: "#84918D" }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ borderRadius: "8px", border: "1px solid #E4EAE5", fontSize: "12px" }} />
                <Bar dataKey="members" name="Members" fill="#075B55" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-semibold">
              <Award className="h-4 w-4 text-[#075B55]" />
              Recently Assigned Workout Plans
            </CardTitle>
            <CardDescription>Active member training schedules</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            {gymAssignments.slice(0, 4).map((asg) => (
              <div key={asg.id} className="rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-2.5 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#202C2B]">{asg.memberName}</span>
                  <StatusBadge status={asg.status} />
                </div>
                <p className="text-[#202C2B] truncate">{asg.workoutPlanName}</p>
                <div className="flex items-center justify-between text-[11px] text-[#84918D]">
                  <span>Coach {asg.trainerName}</span>
                  <span className="font-semibold text-[#075B55]">{asg.completionPct}% done</span>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                <Activity className="h-4 w-4 text-[#075B55]" />
                Members Needing Progress Review
              </CardTitle>
              <CardDescription>Due for fresh measurements or check-in</CardDescription>
            </div>
            <Link href="/fitness/progress">
              <Button variant="ghost" size="sm" className="h-7 text-xs text-[#075B55]">
                Log Now
              </Button>
            </Link>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            {membersNeedingReview.length === 0 ? (
              <p className="py-6 text-center text-[#84918D]">All active members have recent progress logs.</p>
            ) : (
              membersNeedingReview.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between rounded-lg border border-[#E4EAE5] p-2.5"
                >
                  <div>
                    <Link href={`/members/${m.id}`} className="font-semibold text-[#202C2B] hover:text-[#075B55]">
                      {m.fullName}
                    </Link>
                    <p className="text-[11px] text-[#84918D]">
                      Goal: {m.goal} · Last visit {formatDate(m.lastVisitDate)}
                    </p>
                  </div>
                  <Badge variant="warning">{m.measurements.length} logs</Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
