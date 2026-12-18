"use client";

import React, { useEffect, useState } from "react";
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
import { useAuthStore } from "@/store/useAuthStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { staffService } from "@/services/staff.service";
import { mapStaff } from "@/lib/backend-mappers";

export default function StaffPage() {
  const [activeTab, setActiveTab] = useState("dashboard");
  const [editingStaff, setEditingStaff] = useState<StaffMember | null>(null);
  const staff = useGymStore((s) => s.staff);
  const { activeGymId, activeBranchId } = useTenantContext();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const currentUserId = useAuthStore((s) => s.user?.id);
  const [staffReloadCount, setStaffReloadCount] = useState(0);
  const [staffRequestStatus, setStaffRequestStatus] = useState<{
    scope: string;
    error?: string;
  } | null>(null);
  const staffRequestScope = `${activeGymId}:${activeBranchId}:${currentUserId}:${staffReloadCount}`;
  const isLoadingStaff =
    Boolean(isAuthenticated && activeGymId) && staffRequestStatus?.scope !== staffRequestScope;
  const staffLoadError =
    staffRequestStatus?.scope === staffRequestScope ? staffRequestStatus.error ?? null : null;

  useEffect(() => {
    if (!isAuthenticated || !activeGymId) return;

    let active = true;
    staffService
      .list({
        branchId: activeBranchId === "all" ? undefined : activeBranchId,
        limit: 100,
      })
      .then(({ items }) => {
        if (!active) return;
        const loadedStaff = items.map((record) => mapStaff(record, activeGymId));
        useGymStore.setState((state) => ({
          staff: [
            ...state.staff.filter((record) => record.gymId !== activeGymId),
            ...loadedStaff,
          ],
        }));
        setStaffRequestStatus({ scope: staffRequestScope });
      })
      .catch((error: unknown) => {
        if (!active) return;
        setStaffRequestStatus({
          scope: staffRequestScope,
          error:
            error instanceof Error
              ? error.message
              : "Could not load staff records from the server.",
        });
      });

    return () => {
      active = false;
    };
  }, [activeBranchId, activeGymId, isAuthenticated, staffReloadCount, staffRequestScope]);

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
            All Staff ({isLoadingStaff ? "..." : staff.length})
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
            isLoading={isLoadingStaff}
            loadError={staffLoadError}
            onRetry={() => setStaffReloadCount((count) => count + 1)}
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
