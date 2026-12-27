"use client";

import React, { useMemo, useState } from "react";
import { ScanLine } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AttendanceDashboardView } from "@/components/attendance/attendance-dashboard";
import { LiveAttendanceView } from "@/components/attendance/live-attendance";
import { CheckInSystemView } from "@/components/attendance/checkin-system";
import { AttendanceHistoryView } from "@/components/attendance/attendance-history";
import { AttendanceCalendarView } from "@/components/attendance/attendance-calendar";
import { InactiveMembersView } from "@/components/attendance/inactive-members";
import { AttendanceSettingsView } from "@/components/attendance/attendance-settings";
import { BiometricDevicesView } from "@/components/attendance/biometric-devices-view";
import { useGymStore } from "@/store/useGymStore";
import { useAuthStore } from "@/store/useAuthStore";
import { useTenantContext } from "@/hooks/useFilteredData";

export default function AttendancePage() {
  const { activeGymId, activeBranchId, gymBranches, filterByScope } =
    useTenantContext();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const members = useGymStore((s) => s.members);
  const plans = useGymStore((s) => s.plans);
  const trainers = useGymStore((s) => s.trainers);
  const attendance = useGymStore((s) => s.attendance);
  const setActiveBranch = useGymStore((s) => s.setActiveBranch);

  const [tab, setTab] = useState("dashboard");

  const scopedMembers = useMemo(
    () => (isAuthenticated ? filterByScope(members) : []),
    [filterByScope, isAuthenticated, members]
  );
  const scopedAttendance = useMemo(
    () => (isAuthenticated ? filterByScope(attendance) : []),
    [filterByScope, isAuthenticated, attendance]
  );
  const scopedBranches = useMemo(
    () => (isAuthenticated ? gymBranches : []),
    [gymBranches, isAuthenticated]
  );
  const gymPlans = useMemo(
    () => (isAuthenticated ? plans.filter((p) => p.gymId === activeGymId) : []),
    [activeGymId, isAuthenticated, plans]
  );
  const gymTrainers = useMemo(
    () => (isAuthenticated ? trainers.filter((t) => t.gymId === activeGymId) : []),
    [activeGymId, isAuthenticated, trainers]
  );
  return (
    <div className="space-y-6">
      <PageHeader
        title="Attendance & Access Control"
        description="Live attendance records, manual check-in, occupancy, history, and member activity."
        actions={
          <Button onClick={() => setTab("checkin")}>
            <ScanLine className="h-4 w-4" />
            Open Check-in Terminal
          </Button>
        }
      />

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="w-full justify-start overflow-x-auto">
          <TabsTrigger value="dashboard">Dashboard</TabsTrigger>
          <TabsTrigger value="live">Live Inside</TabsTrigger>
          <TabsTrigger value="checkin">Check-in System</TabsTrigger>
          <TabsTrigger value="history">History</TabsTrigger>
          <TabsTrigger value="calendar">Calendar</TabsTrigger>
          <TabsTrigger value="inactive">Inactive Members</TabsTrigger>
          <TabsTrigger value="devices">Devices</TabsTrigger>
          <TabsTrigger value="settings">Settings</TabsTrigger>
        </TabsList>

        <TabsContent value="dashboard">
          <AttendanceDashboardView
            attendance={scopedAttendance}
            members={scopedMembers}
            branches={scopedBranches}
            activeBranchId={activeBranchId}
            onBranchChange={setActiveBranch}
          />
        </TabsContent>

        <TabsContent value="live">
          <LiveAttendanceView
            members={scopedMembers}
            plans={gymPlans}
            organizationId={activeGymId}
            branchId={activeBranchId === "all" ? undefined : activeBranchId}
            branchCount={scopedBranches.length}
          />
        </TabsContent>

        <TabsContent value="checkin">
          <CheckInSystemView
            members={scopedMembers}
            attendance={scopedAttendance}
            branches={scopedBranches}
          />
        </TabsContent>

        <TabsContent value="history">
          <AttendanceHistoryView
            attendance={scopedAttendance}
            members={scopedMembers}
            plans={gymPlans}
            branches={scopedBranches}
          />
        </TabsContent>

        <TabsContent value="calendar">
          <AttendanceCalendarView attendance={scopedAttendance} />
        </TabsContent>

        <TabsContent value="inactive">
          <InactiveMembersView members={scopedMembers} trainers={gymTrainers} />
        </TabsContent>

        <TabsContent value="devices">
          <BiometricDevicesView
            branches={scopedBranches}
            activeBranchId={activeBranchId}
          />
        </TabsContent>

        <TabsContent value="settings">
          <AttendanceSettingsView />
        </TabsContent>
      </Tabs>
    </div>
  );
}
