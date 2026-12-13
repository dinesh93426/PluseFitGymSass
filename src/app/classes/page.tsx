"use client";

import React, { useState } from "react";
import {
  BarChart3,
  Calendar,
  CalendarDays,
  CheckSquare,
  Dumbbell,
  LayoutDashboard,
  Settings2,
  Ticket,
} from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ClassesDashboard } from "@/components/classes/classes-dashboard";
import { AllClassesView } from "@/components/classes/all-classes-view";
import { ClassCalendarView } from "@/components/classes/class-calendar-view";
import { ClassBookingsView } from "@/components/classes/class-bookings-view";
import { TrainerClassesView } from "@/components/classes/trainer-classes-view";
import { ClassAttendanceView } from "@/components/classes/class-attendance-view";
import { ClassAnalyticsView, ClassSettingsView } from "@/components/classes/class-analytics-and-settings";
import { useGymStore } from "@/store/useGymStore";

export default function ClassesPage() {
  const [activeTab, setActiveTab] = useState("dashboard");
  const classes = useGymStore((s) => s.classes);
  const classBookings = useGymStore((s) => s.classBookings);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Classes & Group Sessions"
        description="Studio timetable, multi-view calendar, member booking & waitlist workflows, class attendance, and performance analytics."
      />

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-5">
        <TabsList className="flex flex-wrap h-auto gap-1">
          <TabsTrigger value="dashboard" className="gap-1.5">
            <LayoutDashboard className="h-3.5 w-3.5" />
            Dashboard
          </TabsTrigger>
          <TabsTrigger value="classes" className="gap-1.5">
            <CalendarDays className="h-3.5 w-3.5" />
            All Classes ({classes.length})
          </TabsTrigger>
          <TabsTrigger value="calendar" className="gap-1.5">
            <Calendar className="h-3.5 w-3.5" />
            Calendar
          </TabsTrigger>
          <TabsTrigger value="bookings" className="gap-1.5">
            <Ticket className="h-3.5 w-3.5" />
            Bookings ({classBookings.length})
          </TabsTrigger>
          <TabsTrigger value="trainers" className="gap-1.5">
            <Dumbbell className="h-3.5 w-3.5" />
            Trainers
          </TabsTrigger>
          <TabsTrigger value="attendance" className="gap-1.5">
            <CheckSquare className="h-3.5 w-3.5" />
            Attendance
          </TabsTrigger>
          <TabsTrigger value="analytics" className="gap-1.5">
            <BarChart3 className="h-3.5 w-3.5" />
            Analytics
          </TabsTrigger>
          <TabsTrigger value="settings" className="gap-1.5">
            <Settings2 className="h-3.5 w-3.5" />
            Settings
          </TabsTrigger>
        </TabsList>

        <TabsContent value="dashboard">
          <ClassesDashboard />
        </TabsContent>

        <TabsContent value="classes">
          <AllClassesView />
        </TabsContent>

        <TabsContent value="calendar">
          <ClassCalendarView />
        </TabsContent>

        <TabsContent value="bookings">
          <ClassBookingsView />
        </TabsContent>

        <TabsContent value="trainers">
          <TrainerClassesView />
        </TabsContent>

        <TabsContent value="attendance">
          <ClassAttendanceView />
        </TabsContent>

        <TabsContent value="analytics">
          <ClassAnalyticsView />
        </TabsContent>

        <TabsContent value="settings">
          <ClassSettingsView />
        </TabsContent>
      </Tabs>
    </div>
  );
}
