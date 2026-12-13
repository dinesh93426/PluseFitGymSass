"use client";

import React from "react";
import Link from "next/link";
import { Activity, ClipboardList, LayoutDashboard, UserCheck, Utensils } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { FitnessDashboard } from "@/components/fitness/fitness-dashboard";
import { WorkoutPlanBuilder } from "@/components/fitness/workout-plan-builder";
import { WorkoutAssignmentsView } from "@/components/fitness/workout-assignments-view";
import { useGymStore } from "@/store/useGymStore";

export default function WorkoutPlansPage() {
  const workoutPlans = useGymStore((s) => s.workoutPlans);
  const workoutAssignments = useGymStore((s) => s.workoutAssignments);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Fitness & Workout Plans"
        description="Fitness dashboard, visual weekly workout plan builder, and member workout assignments."
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href="/fitness/exercises">
              <Button variant="outline">
                <Activity className="h-4 w-4 text-[#075B55]" />
                Exercise Library
              </Button>
            </Link>
            <Link href="/fitness/diets">
              <Button variant="outline">
                <Utensils className="h-4 w-4 text-[#075B55]" />
                Diet Plans
              </Button>
            </Link>
          </div>
        }
      />

      <Tabs defaultValue="dashboard" className="space-y-5">
        <TabsList className="flex flex-wrap h-auto gap-1">
          <TabsTrigger value="dashboard" className="gap-1.5">
            <LayoutDashboard className="h-3.5 w-3.5" />
            Fitness Dashboard
          </TabsTrigger>
          <TabsTrigger value="builder" className="gap-1.5">
            <ClipboardList className="h-3.5 w-3.5" />
            Workout Plan Builder ({workoutPlans.length})
          </TabsTrigger>
          <TabsTrigger value="assignments" className="gap-1.5">
            <UserCheck className="h-3.5 w-3.5" />
            Member Assignments ({workoutAssignments.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="dashboard">
          <FitnessDashboard />
        </TabsContent>

        <TabsContent value="builder">
          <WorkoutPlanBuilder />
        </TabsContent>

        <TabsContent value="assignments">
          <WorkoutAssignmentsView />
        </TabsContent>
      </Tabs>
    </div>
  );
}
