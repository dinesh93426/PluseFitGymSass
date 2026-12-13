"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { ClipboardList, Dumbbell, ExternalLink, Target, Utensils } from "lucide-react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/ui/select";
import { StatusBadge } from "@/components/shared/status-badge";
import { ChartCard } from "@/components/shared/chart-card";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { formatDate } from "@/lib/format";

export function MemberFitnessProfile() {
  const { filterByScope } = useTenantContext();
  const members = useGymStore((s) => s.members);
  const trainers = useGymStore((s) => s.trainers);
  const workoutPlans = useGymStore((s) => s.workoutPlans);
  const dietPlans = useGymStore((s) => s.dietPlans);
  const workoutAssignments = useGymStore((s) => s.workoutAssignments);
  const fitnessAssessments = useGymStore((s) => s.fitnessAssessments);
  const fitnessGoals = useGymStore((s) => s.fitnessGoals);

  const scopedMembers = useMemo(() => filterByScope(members), [filterByScope, members]);
  const [selectedId, setSelectedId] = useState(scopedMembers[0]?.id ?? "");

  const member = useMemo(
    () => scopedMembers.find((m) => m.id === selectedId) ?? scopedMembers[0] ?? null,
    [scopedMembers, selectedId]
  );

  if (!member) return null;

  const assignedTrainer = trainers.find((t) => t.id === member.assignedTrainerId);
  const activeWorkout = workoutPlans.find((w) => w.id === member.workoutPlanId);
  const activeDiet = dietPlans.find((d) => d.id === member.dietPlanId);
  const memberAssignments = workoutAssignments.filter((a) => a.memberId === member.id);
  const memberAssessments = fitnessAssessments.filter((a) => a.memberId === member.id);
  const memberGoals = fitnessGoals.filter((g) => g.memberId === member.id);

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="w-64">
              <SelectField
                value={member.id}
                onChange={(e) => setSelectedId(e.target.value)}
                options={scopedMembers.map((m) => ({
                  label: `${m.fullName} (${m.memberCode})`,
                  value: m.id,
                }))}
              />
            </div>
            <Badge variant="default">{member.goal}</Badge>
            <StatusBadge status={member.status} />
          </div>
          <Link href={`/members/${member.id}`}>
            <Button variant="outline" size="sm">
              <ExternalLink className="h-3.5 w-3.5" />
              Open Full Member Record
            </Button>
          </Link>
        </CardContent>
      </Card>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm">
              <Dumbbell className="h-4 w-4 text-[#075B55]" />
              Current Workout Plan
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs space-y-1">
            <p className="text-sm font-semibold text-[#202C2B]">
              {activeWorkout?.name ?? memberAssignments[0]?.workoutPlanName ?? "No workout plan assigned"}
            </p>
            <p className="text-[#84918D]">
              Assigned Coach: {assignedTrainer?.name ?? "Unassigned"}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm">
              <Utensils className="h-4 w-4 text-[#075B55]" />
              Current Diet Plan
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs space-y-1">
            <p className="text-sm font-semibold text-[#202C2B]">
              {activeDiet?.name ?? "No diet plan assigned"}
            </p>
            <p className="text-[#84918D]">
              {activeDiet ? `${activeDiet.calories} kcal · ${activeDiet.proteinGrams}g protein (Est.)` : "Assign from Diet Plans"}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm">
              <Target className="h-4 w-4 text-[#075B55]" />
              Active Goals &amp; Assessments
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs space-y-1">
            <p className="text-sm font-semibold text-[#202C2B]">
              {memberGoals.length} Goals · {memberAssessments.length} Assessments
            </p>
            <p className="text-[#84918D]">
              Visits this month: {member.visitsThisMonth} · Last visit {formatDate(member.lastVisitDate)}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Progress Chart & Assessment History */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <ChartCard
          title="Weight & Body Fat Trend"
          description="Historical measurements for selected member"
          className="lg:col-span-7"
        >
          {member.measurements.length === 0 ? (
            <div className="flex h-56 items-center justify-center text-xs text-[#84918D]">
              No measurements logged yet for {member.fullName}.
            </div>
          ) : (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={member.measurements}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EEF2EA" />
                  <XAxis dataKey="date" tickFormatter={formatDate} tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} />
                  <Tooltip />
                  <Line type="monotone" dataKey="weightKg" name="Weight (kg)" stroke="#202C2B" strokeWidth={2} />
                  <Line type="monotone" dataKey="bodyFatPct" name="Body Fat %" stroke="#075B55" strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </ChartCard>

        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <ClipboardList className="h-4 w-4 text-[#075B55]" />
              Assessment &amp; Trainer Notes
            </CardTitle>
            <CardDescription>{member.notes || "Coach remarks and evaluation logs"}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            {memberAssessments.length === 0 ? (
              <p className="text-[#84918D]">No coach assessments recorded yet.</p>
            ) : (
              memberAssessments.map((fa) => (
                <div key={fa.id} className="rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-3 space-y-1">
                  <div className="flex justify-between font-semibold">
                    <span>{formatDate(fa.date)}</span>
                    <span className="text-[#075B55]">{fa.fitnessLevel}</span>
                  </div>
                  <p className="text-[#202C2B]">{fa.strengthScore}</p>
                  <p className="text-[#84918D]">{fa.observations}</p>
                </div>
              ))
            )}

            {memberGoals.map((g) => (
              <div key={g.id} className="rounded-lg border border-[#A8D5C8] bg-[#E8F3EF] p-3 space-y-1">
                <div className="flex justify-between font-semibold text-[#075B55]">
                  <span>Goal: {g.title}</span>
                  <span>{g.progressPct}%</span>
                </div>
                <p className="text-[11px] text-[#B45309]">
                  {g.milestones.filter((m) => m.achieved).length}/{g.milestones.length} milestones achieved
                </p>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
