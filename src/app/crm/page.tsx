"use client";

import React, { useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CrmDashboardView } from "@/components/crm/crm-dashboard";
import { LeadForm } from "@/components/crm/lead-form";
import { LeadsTableAndKanban } from "@/components/crm/leads-table-and-kanban";
import { FollowUpsView } from "@/components/crm/followups-view";
import { TrialBookingsView } from "@/components/crm/trial-bookings-view";
import { LeadSourcesAnalyticsView } from "@/components/crm/lead-sources-analytics";
import { CrmSettingsView } from "@/components/crm/crm-settings";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { Lead } from "@/types/gym";
import { getLocalYmd } from "@/lib/format";
import { toast } from "sonner";

export default function CrmPage() {
  const { activeGymId, activeBranchId, gymBranches, filterByScope } = useTenantContext();
  const leads = useGymStore((s) => s.leads);
  const followUps = useGymStore((s) => s.followUps);
  const trialBookings = useGymStore((s) => s.trialBookings);
  const plans = useGymStore((s) => s.plans);
  const staff = useGymStore((s) => s.staff);
  const trainers = useGymStore((s) => s.trainers);

  const setActiveBranch = useGymStore((s) => s.setActiveBranch);
  const addLead = useGymStore((s) => s.addLead);
  const updateLead = useGymStore((s) => s.updateLead);

  const [tab, setTab] = useState("dashboard");
  const [editingLead, setEditingLead] = useState<Lead | null>(null);

  const scopedLeads = useMemo(() => filterByScope(leads), [filterByScope, leads]);
  const scopedFollowUps = useMemo(() => filterByScope(followUps), [filterByScope, followUps]);
  const scopedTrials = useMemo(() => filterByScope(trialBookings), [filterByScope, trialBookings]);
  const gymPlans = useMemo(() => plans.filter((p) => p.gymId === activeGymId), [plans, activeGymId]);
  const gymTrainers = useMemo(() => trainers.filter((t) => t.gymId === activeGymId), [trainers, activeGymId]);

  const staffNames = useMemo(() => {
    const names = staff.filter((s) => s.gymId === activeGymId).map((s) => s.name);
    return names.length ? names : ["Priya Menon", "Rohan Deshmukh", "Meera Nair", "Kabir Malhotra"];
  }, [staff, activeGymId]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Leads & Sales CRM"
        description="Capture inquiries, manage your drag-and-drop sales pipeline, track follow-ups, trials & source ROI."
        actions={
          <Button onClick={() => setTab("add")}>
            <Plus className="h-4 w-4" />
            Add New Lead
          </Button>
        }
      />

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="w-full justify-start overflow-x-auto">
          <TabsTrigger value="dashboard">Dashboard</TabsTrigger>
          <TabsTrigger value="leads">All Leads &amp; Pipeline ({scopedLeads.length})</TabsTrigger>
          <TabsTrigger value="add">Add Lead</TabsTrigger>
          <TabsTrigger value="followups">Follow-ups ({scopedFollowUps.length})</TabsTrigger>
          <TabsTrigger value="trials">Trial Bookings ({scopedTrials.length})</TabsTrigger>
          <TabsTrigger value="sources">Source Analytics</TabsTrigger>
          <TabsTrigger value="settings">CRM Settings</TabsTrigger>
        </TabsList>

        <TabsContent value="dashboard">
          <CrmDashboardView
            leads={scopedLeads}
            followUps={scopedFollowUps}
            trialBookings={scopedTrials}
            branches={gymBranches}
            activeBranchId={activeBranchId}
            onBranchChange={setActiveBranch}
          />
        </TabsContent>

        <TabsContent value="leads">
          <LeadsTableAndKanban
            leads={scopedLeads}
            staffNames={staffNames}
            onEditLead={(l) => setEditingLead(l)}
          />
        </TabsContent>

        <TabsContent value="add">
          <LeadForm
            branches={gymBranches}
            plans={gymPlans}
            staffNames={staffNames}
            onCancel={() => setTab("leads")}
            onSubmitValues={(values) => {
              const res = addLead({
                gymId: activeGymId,
                branchId: values.branchId,
                fullName: values.fullName,
                phone: values.phone,
                email: values.email,
                age: values.age,
                gender: values.gender,
                location: values.location,
                source: values.source,
                interestPlan: values.interestPlan,
                fitnessGoal: values.fitnessGoal,
                preferredJoiningDate: values.preferredJoiningDate,
                preferredContactMethod: values.preferredContactMethod,
                budgetRange: values.budgetRange,
                estimatedValue: values.estimatedValue,
                stage: "New",
                assignedTo: values.assignedTo,
                nextFollowUp: getLocalYmd(1),
                notes: values.notes ?? "",
              });
              if (!res.ok) {
                toast.error(res.message);
                return;
              }
              toast.success(res.message);
              setTab("leads");
            }}
          />
        </TabsContent>

        <TabsContent value="followups">
          <FollowUpsView
            followUps={scopedFollowUps}
            leads={scopedLeads}
            staffNames={staffNames}
          />
        </TabsContent>

        <TabsContent value="trials">
          <TrialBookingsView
            trialBookings={scopedTrials}
            leads={scopedLeads}
            trainers={gymTrainers}
            plans={gymPlans}
          />
        </TabsContent>

        <TabsContent value="sources">
          <LeadSourcesAnalyticsView
            leads={scopedLeads}
            branches={gymBranches}
            activeBranchId={activeBranchId}
            onBranchChange={setActiveBranch}
          />
        </TabsContent>

        <TabsContent value="settings">
          <CrmSettingsView />
        </TabsContent>
      </Tabs>

      {/* Edit Lead Modal */}
      <Dialog open={!!editingLead} onOpenChange={(o) => !o && setEditingLead(null)}>
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle>Edit Lead — {editingLead?.fullName}</DialogTitle>
            <DialogDescription>Update prospect details and enquiry preferences.</DialogDescription>
          </DialogHeader>
          {editingLead && (
            <LeadForm
              key={editingLead.id}
              initialLead={editingLead}
              branches={gymBranches}
              plans={gymPlans}
              staffNames={staffNames}
              submitLabel="Save Lead Changes"
              onCancel={() => setEditingLead(null)}
              onSubmitValues={(values) => {
                updateLead(editingLead.id, {
                  ...values,
                  notes: values.notes ?? "",
                });
                toast.success(`Updated lead ${values.fullName}`);
                setEditingLead(null);
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
