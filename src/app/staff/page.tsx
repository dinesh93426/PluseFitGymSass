"use client";

import React, { useState } from "react";
import Link from "next/link";
import { BarChart3, Clock, Dumbbell, LayoutDashboard, UserPlus, Users, Wallet } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { StaffDashboard } from "@/components/team/staff-dashboard";
import { StaffDirectory } from "@/components/team/staff-directory";
import { StaffForm } from "@/components/team/staff-form";
import { StaffAttendanceView } from "@/components/team/staff-attendance-view";
import { StaffPerformanceAnalytics } from "@/components/team/staff-performance-analytics";
import { StaffMember } from "@/types/gym";
import { useGymStore } from "@/store/useGymStore";

export default function StaffPage() {
  const [activeTab, setActiveTab] = useState("dashboard");
  const [editingStaff, setEditingStaff] = useState<StaffMember | null>(null);
  const staff = useGymStore((s) => s.staff);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Staff Management & Operations"
        description="Team overview, employee directory, shift attendance, onboarding, and performance analytics."
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href="/trainers">
              <Button variant="outline">
                <Dumbbell className="h-4 w-4 text-[#075B55]" />
                Trainers &amp; Schedule
              </Button>
            </Link>
            <Link href="/payroll">
              <Button variant="outline">
                <Wallet className="h-4 w-4 text-[#075B55]" />
                Payroll
              </Button>
            </Link>
          </div>
        }
      />

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-5">
        <TabsList className="flex flex-wrap h-auto gap-1">
          <TabsTrigger value="dashboard" className="gap-1.5">
            <LayoutDashboard className="h-3.5 w-3.5" />
            Dashboard
          </TabsTrigger>
          <TabsTrigger value="directory" className="gap-1.5">
            <Users className="h-3.5 w-3.5" />
            All Staff ({staff.length})
          </TabsTrigger>
          <TabsTrigger value="add" className="gap-1.5">
            <UserPlus className="h-3.5 w-3.5" />
            Add Staff
          </TabsTrigger>
          <TabsTrigger value="attendance" className="gap-1.5">
            <Clock className="h-3.5 w-3.5" />
            Staff Attendance
          </TabsTrigger>
          <TabsTrigger value="analytics" className="gap-1.5">
            <BarChart3 className="h-3.5 w-3.5" />
            Performance Analytics
          </TabsTrigger>
        </TabsList>

        <TabsContent value="dashboard">
          <StaffDashboard />
        </TabsContent>

        <TabsContent value="directory">
          <StaffDirectory
            onAddClick={() => setActiveTab("add")}
            onEditStaff={(st) => setEditingStaff(st)}
          />
        </TabsContent>

        <TabsContent value="add">
          <StaffForm
            onSuccess={() => setActiveTab("directory")}
            onCancel={() => setActiveTab("directory")}
          />
        </TabsContent>

        <TabsContent value="attendance">
          <StaffAttendanceView />
        </TabsContent>

        <TabsContent value="analytics">
          <StaffPerformanceAnalytics />
        </TabsContent>
      </Tabs>

      {/* Edit Staff Modal */}
      <Dialog open={Boolean(editingStaff)} onOpenChange={(o) => !o && setEditingStaff(null)}>
        <DialogContent className="max-w-4xl max-h-[88vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Edit Staff Member</DialogTitle>
            <DialogDescription>
              Update personal, employment, and masked demo salary settings.
            </DialogDescription>
          </DialogHeader>
          {editingStaff ? (
            <StaffForm
              key={editingStaff.id}
              initialStaff={editingStaff}
              onSuccess={() => setEditingStaff(null)}
              onCancel={() => setEditingStaff(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
