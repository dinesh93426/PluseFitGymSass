"use client";

import React, { useMemo, useState } from "react";
import { ScanLine, Wifi, WifiOff } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AttendanceDashboardView } from "@/components/attendance/attendance-dashboard";
import { LiveAttendanceView } from "@/components/attendance/live-attendance";
import { CheckInSystemView } from "@/components/attendance/checkin-system";
import { AttendanceHistoryView } from "@/components/attendance/attendance-history";
import { AttendanceCalendarView } from "@/components/attendance/attendance-calendar";
import { InactiveMembersView } from "@/components/attendance/inactive-members";
import { AttendanceSettingsView } from "@/components/attendance/attendance-settings";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { toast } from "sonner";

export default function AttendancePage() {
  const { activeGymId, activeBranchId, gymBranches, filterByScope, getBranchName } =
    useTenantContext();
  const members = useGymStore((s) => s.members);
  const plans = useGymStore((s) => s.plans);
  const trainers = useGymStore((s) => s.trainers);
  const attendance = useGymStore((s) => s.attendance);
  const devices = useGymStore((s) => s.devices);
  const attendanceSettings = useGymStore((s) => s.attendanceSettings);
  const setActiveBranch = useGymStore((s) => s.setActiveBranch);
  const toggleDeviceStatus = useGymStore((s) => s.toggleDeviceStatus);

  const [tab, setTab] = useState("dashboard");

  const scopedMembers = useMemo(() => filterByScope(members), [filterByScope, members]);
  const scopedAttendance = useMemo(() => filterByScope(attendance), [filterByScope, attendance]);
  const scopedDevices = useMemo(() => filterByScope(devices), [filterByScope, devices]);
  const gymPlans = useMemo(() => plans.filter((p) => p.gymId === activeGymId), [plans, activeGymId]);
  const gymTrainers = useMemo(() => trainers.filter((t) => t.gymId === activeGymId), [trainers, activeGymId]);

  const insideCount = scopedAttendance.filter(
    (a) => a.status === "Granted" && !a.checkOutTime && a.checkInTime.startsWith("2026-12-11")
  ).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Attendance & Access Control"
        description="Live floor occupancy, simulated QR/RFID/Biometric check-in, calendar heatmaps, inactive alerts & settings."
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
          <TabsTrigger value="live">Live Inside ({insideCount})</TabsTrigger>
          <TabsTrigger value="checkin">Check-in System</TabsTrigger>
          <TabsTrigger value="history">History ({scopedAttendance.length})</TabsTrigger>
          <TabsTrigger value="calendar">Calendar</TabsTrigger>
          <TabsTrigger value="inactive">Inactive Members</TabsTrigger>
          <TabsTrigger value="devices">Devices ({scopedDevices.length})</TabsTrigger>
          <TabsTrigger value="settings">Settings</TabsTrigger>
        </TabsList>

        <TabsContent value="dashboard">
          <AttendanceDashboardView
            attendance={scopedAttendance}
            members={scopedMembers}
            plans={gymPlans}
            branches={gymBranches}
            activeBranchId={activeBranchId}
            onBranchChange={setActiveBranch}
          />
        </TabsContent>

        <TabsContent value="live">
          <LiveAttendanceView
            attendance={scopedAttendance}
            members={scopedMembers}
            plans={gymPlans}
            maxOccupancy={attendanceSettings.maxOccupancy}
          />
        </TabsContent>

        <TabsContent value="checkin">
          <CheckInSystemView
            members={scopedMembers}
            attendance={scopedAttendance}
            defaultDeviceId={scopedDevices[0]?.id}
          />
        </TabsContent>

        <TabsContent value="history">
          <AttendanceHistoryView
            attendance={scopedAttendance}
            members={scopedMembers}
            plans={gymPlans}
          />
        </TabsContent>

        <TabsContent value="calendar">
          <AttendanceCalendarView attendance={scopedAttendance} />
        </TabsContent>

        <TabsContent value="inactive">
          <InactiveMembersView members={scopedMembers} trainers={gymTrainers} />
        </TabsContent>

        <TabsContent value="devices">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {scopedDevices.map((dev) => (
              <Card key={dev.id} className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#E4EAE5] bg-[#EEF2EA]">
                      {dev.status === "Online" ? (
                        <Wifi className="h-4 w-4 text-[#27845C]" />
                      ) : (
                        <WifiOff className="h-4 w-4 text-[#D96C6C]" />
                      )}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-[#202C2B]">{dev.name}</p>
                        <StatusBadge status={dev.status} />
                      </div>
                      <p className="mt-0.5 text-xs text-[#84918D]">
                        {dev.model} · {dev.type} · {getBranchName(dev.branchId)}
                      </p>
                      <p className="mt-1 font-mono text-[11px] text-[#84918D]">
                        IP: {dev.ipAddress} · Today Scans (Sim): {dev.todayScans}
                      </p>
                    </div>
                  </div>
                  <Switch
                    checked={dev.status === "Online"}
                    onCheckedChange={() => {
                      toggleDeviceStatus(dev.id);
                      toast.info(`${dev.name} toggled`);
                    }}
                  />
                </div>
              </Card>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="settings">
          <AttendanceSettingsView branches={gymBranches} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
