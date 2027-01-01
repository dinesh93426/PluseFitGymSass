"use client";

import React, { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Calendar,
  Edit2,
  Mail,
  MessageSquare,
  Phone,
  Plus,
  UserPlus,
  UserX,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SelectField } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { StatusBadge } from "@/components/shared/status-badge";
import { ALL_LEAD_STAGES } from "@/components/crm/leads-table-and-kanban";
import { LeadForm } from "@/components/crm/lead-form";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { LeadFollowUp, LeadStage, TrialBooking } from "@/types/gym";
import { formatDate, formatINR, getInitials, getLocalYmd } from "@/lib/format";
import { toast } from "sonner";

export default function LeadDetailsPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <div className="h-28 animate-pulse rounded-xl border border-[#E4EAE5] bg-white" />
          <div className="h-64 animate-pulse rounded-xl border border-[#E4EAE5] bg-white" />
        </div>
      }
    >
      <LeadDetailsContent />
    </Suspense>
  );
}

function LeadDetailsContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { gymBranches, getBranchName } = useTenantContext();

  const leads = useGymStore((s) => s.leads);
  const plans = useGymStore((s) => s.plans);
  const trainers = useGymStore((s) => s.trainers);
  const staff = useGymStore((s) => s.staff);
  const followUps = useGymStore((s) => s.followUps);

  const updateLead = useGymStore((s) => s.updateLead);
  const updateLeadStage = useGymStore((s) => s.updateLeadStage);
  const assignLeadStaff = useGymStore((s) => s.assignLeadStaff);
  const addLeadNote = useGymStore((s) => s.addLeadNote);
  const addFollowUp = useGymStore((s) => s.addFollowUp);
  const addTrialBooking = useGymStore((s) => s.addTrialBooking);
  const convertLeadToMember = useGymStore((s) => s.convertLeadToMember);
  const sendQuickWhatsApp = useGymStore((s) => s.sendQuickWhatsApp);

  const lead = useMemo(
    () => leads.find((l) => l.id === params.id) ?? null,
    [leads, params.id]
  );

  const [editOpen, setEditOpen] = useState(false);
  const [followUpOpen, setFollowUpOpen] = useState(false);
  const [trialOpen, setTrialOpen] = useState(false);
  const [convertOpen, setConvertOpen] = useState(false);
  const [noteTitle, setNoteTitle] = useState("");
  const [noteBody, setNoteBody] = useState("");

  const [fuDate, setFuDate] = useState(() => getLocalYmd(1));
  const [fuTime, setFuTime] = useState("11:30");
  const [fuType, setFuType] = useState<LeadFollowUp["type"]>("Phone Call");
  const [fuNotes, setFuNotes] = useState("");

  const [trialDate, setTrialDate] = useState(() => getLocalYmd(2));
  const [trialTime, setTrialTime] = useState("08:00 AM");
  const [trialTrainerId, setTrialTrainerId] = useState("");
  const [trialCat, setTrialCat] = useState<TrialBooking["workoutCategory"]>("Strength");
  const [convertPlanId, setConvertPlanId] = useState("");

  if (!lead) {
    return (
      <Card className="p-12 text-center space-y-3">
        <p className="text-base font-semibold text-[#202C2B]">Lead not found</p>
        <Link href="/crm">
          <Button>Back to CRM Pipeline</Button>
        </Link>
      </Card>
    );
  }

  const gymPlans = plans.filter((p) => p.gymId === lead.gymId);
  const gymTrainers = trainers.filter((t) => t.gymId === lead.gymId);
  const staffNames = staff.filter((s) => s.gymId === lead.gymId).map((s) => s.name);
  const leadFollowUps = followUps.filter((f) => f.leadId === lead.id);

  const handleAddNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteTitle.trim() || !noteBody.trim()) return;
    addLeadNote(lead.id, noteTitle.trim(), noteBody.trim());
    toast.success("Added note to lead timeline");
    setNoteTitle("");
    setNoteBody("");
  };

  return (
    <div className="space-y-6">
      <Link
        href="/crm"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#84918D] hover:text-[#202C2B]"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Leads &amp; CRM
      </Link>

      {/* Header */}
      <div className="flex flex-col gap-4 rounded-xl border border-[#E4EAE5] bg-white p-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-4">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#075B55] text-lg font-bold text-white">
            {getInitials(lead.fullName)}
          </div>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold text-[#202C2B]">{lead.fullName}</h1>
              <StatusBadge status={lead.stage} />
              <span className="rounded-md bg-[#EEF2EA] px-2 py-0.5 text-[11px] font-medium text-[#202C2B]">
                {lead.source}
              </span>
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#84918D]">
              <span className="inline-flex items-center gap-1 font-mono"><Phone className="h-3.5 w-3.5" /> {lead.phone}</span>
              <span className="inline-flex items-center gap-1"><Mail className="h-3.5 w-3.5" /> {lead.email}</span>
              <span>Branch: <strong>{getBranchName(lead.branchId)}</strong></span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              sendQuickWhatsApp(
                lead.fullName,
                lead.phone,
                `Hi ${lead.fullName}, following up on your ${lead.interestPlan} enquiry!`,
                "Lead Direct WhatsApp (Simulated)"
              );
              toast.success(`Simulated WhatsApp sent to ${lead.fullName}`);
            }}
          >
            <MessageSquare className="h-3.5 w-3.5 text-[#27845C]" />
            WhatsApp
          </Button>
          <Button size="sm" variant="outline" onClick={() => setEditOpen(true)}>
            <Edit2 className="h-3.5 w-3.5" />
            Edit
          </Button>
          <Button size="sm" variant="outline" onClick={() => setFollowUpOpen(true)}>
            <Calendar className="h-3.5 w-3.5" />
            Schedule Follow-up
          </Button>
          <Button size="sm" variant="outline" onClick={() => setTrialOpen(true)}>
            Schedule Trial
          </Button>
          {lead.stage !== "Converted" && (
            <>
              <Button
                size="sm"
                onClick={() => {
                  setConvertPlanId(gymPlans[0]?.id ?? "");
                  setConvertOpen(true);
                }}
              >
                <UserPlus className="h-3.5 w-3.5" />
                Mark Converted
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="text-[#D96C6C] hover:bg-[#F9EBEB]"
                onClick={() => {
                  updateLeadStage(lead.id, "Lost");
                  toast.info(`Marked ${lead.fullName} as Lost`);
                }}
              >
                <UserX className="h-3.5 w-3.5" />
                Mark Lost
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Stage & Staff Quick Controls + Personal & Enquiry Cards */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle>Personal &amp; Contact Information</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-3 text-xs">
            <div><p className="text-[#84918D]">Age &amp; Gender</p><p className="font-semibold">{lead.age ?? 27} yrs · {lead.gender ?? "Male"}</p></div>
            <div><p className="text-[#84918D]">Location</p><p className="font-semibold">{lead.location ?? "Bengaluru"}</p></div>
            <div><p className="text-[#84918D]">Preferred Contact</p><p className="font-semibold">{lead.preferredContactMethod ?? "WhatsApp"}</p></div>
            <div><p className="text-[#84918D]">Created Date</p><p className="font-mono font-semibold">{formatDate(lead.createdAt)}</p></div>
            <div className="col-span-2">
              <p className="text-[#84918D] mb-1">Lead Status</p>
              <SelectField
                value={lead.stage}
                onChange={(e) => {
                  updateLeadStage(lead.id, e.target.value as LeadStage);
                  toast.success(`Status updated to ${e.target.value}`);
                }}
                options={ALL_LEAD_STAGES.map((s) => ({ label: s, value: s }))}
              />
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle>Enquiry &amp; Assignment Details</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-3 text-xs">
            <div><p className="text-[#84918D]">Interested Plan</p><p className="font-semibold">{lead.interestPlan} ({formatINR(lead.estimatedValue)})</p></div>
            <div><p className="text-[#84918D]">Fitness Goal</p><p className="font-semibold">{lead.fitnessGoal ?? "General Fitness"}</p></div>
            <div><p className="text-[#84918D]">Budget Range</p><p className="font-semibold">{lead.budgetRange ?? "—"}</p></div>
            <div><p className="text-[#84918D]">Trial Slot</p><p className="font-mono font-semibold">{lead.trialDate ?? "Not scheduled"}</p></div>
            <div className="col-span-2">
              <p className="text-[#84918D] mb-1">Assigned Sales Staff</p>
              <SelectField
                value={lead.assignedTo}
                onChange={(e) => {
                  assignLeadStaff(lead.id, e.target.value);
                  toast.success(`Assigned to ${e.target.value}`);
                }}
                options={(staffNames.length ? staffNames : [lead.assignedTo]).map((s) => ({ label: s, value: s }))}
              />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Follow-up History + Notes & Activity Timeline */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Follow-up History ({leadFollowUps.length})</CardTitle>
            <CardDescription>Scheduled calls, WhatsApp &amp; visits</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            {leadFollowUps.length === 0 ? (
              <p className="text-[#84918D]">No follow-ups logged yet.</p>
            ) : (
              leadFollowUps.map((f) => (
                <div key={f.id} className="rounded-lg border border-[#E4EAE5] p-3 space-y-1">
                  <div className="flex justify-between font-semibold">
                    <span>{f.type} · {f.scheduledAt}</span>
                    <StatusBadge status={f.status} />
                  </div>
                  <p className="text-[#84918D]">{f.notes}</p>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle>Notes &amp; Activity Timeline</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <form onSubmit={handleAddNote} className="space-y-2 rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-3">
              <Input value={noteTitle} onChange={(e) => setNoteTitle(e.target.value)} placeholder="Note title (e.g. Sent pricing brochure)" required />
              <Textarea value={noteBody} onChange={(e) => setNoteBody(e.target.value)} placeholder="Add sales call outcome or objections..." rows={2} required />
              <Button type="submit" size="sm">
                <Plus className="h-3.5 w-3.5" />
                Add Note
              </Button>
            </form>

            <div className="space-y-2.5">
              {(lead.activities ?? []).map((act) => (
                <div key={act.id} className="rounded-lg border border-[#E4EAE5] p-3">
                  <div className="flex justify-between font-semibold text-[#202C2B]">
                    <span>{act.title}</span>
                    <span className="text-[10px] font-normal text-[#A3ADA8]">{act.timestamp}</span>
                  </div>
                  <p className="mt-1 text-[#84918D]">{act.description}</p>
                  <p className="mt-1 text-[10px] text-[#84918D]">By {act.actor}</p>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Edit Modal */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle>Edit Lead — {lead.fullName}</DialogTitle>
          </DialogHeader>
          <LeadForm
            initialLead={lead}
            branches={gymBranches}
            plans={gymPlans}
            staffNames={staffNames.length ? staffNames : [lead.assignedTo]}
            submitLabel="Save Changes"
            onCancel={() => setEditOpen(false)}
            onSubmitValues={(values) => {
              updateLead(lead.id, { ...values, notes: values.notes ?? "" });
              toast.success("Updated lead details");
              setEditOpen(false);
            }}
          />
        </DialogContent>
      </Dialog>

      {/* Schedule Follow-up Modal */}
      <Dialog open={followUpOpen} onOpenChange={setFollowUpOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Schedule Follow-up</DialogTitle>
            <DialogDescription>{lead.fullName}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <SelectField
              value={fuType}
              onChange={(e) => setFuType(e.target.value as LeadFollowUp["type"])}
              options={["Phone Call", "WhatsApp", "SMS", "In-person Visit", "Email"].map((t) => ({ label: t, value: t }))}
            />
            <div className="grid grid-cols-2 gap-2">
              <Input type="date" value={fuDate} onChange={(e) => setFuDate(e.target.value)} />
              <Input type="time" value={fuTime} onChange={(e) => setFuTime(e.target.value)} />
            </div>
            <Textarea value={fuNotes} onChange={(e) => setFuNotes(e.target.value)} placeholder="Call agenda..." rows={2} />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setFollowUpOpen(false)}>Cancel</Button>
              <Button
                onClick={() => {
                  addFollowUp({
                    gymId: lead.gymId,
                    branchId: lead.branchId,
                    leadId: lead.id,
                    leadName: lead.fullName,
                    phone: lead.phone,
                    assignedTo: lead.assignedTo,
                    scheduledAt: `${fuDate} ${fuTime}`,
                    type: fuType,
                    status: "Pending",
                    notes: fuNotes || "Scheduled follow-up",
                  });
                  toast.success("Follow-up scheduled");
                  setFollowUpOpen(false);
                }}
              >
                Schedule
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Schedule Trial Modal */}
      <Dialog open={trialOpen} onOpenChange={setTrialOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Schedule Trial Workout</DialogTitle>
            <DialogDescription>{lead.fullName}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <Input type="date" value={trialDate} onChange={(e) => setTrialDate(e.target.value)} />
              <Input value={trialTime} onChange={(e) => setTrialTime(e.target.value)} />
            </div>
            <SelectField
              value={trialTrainerId || gymTrainers[0]?.id || ""}
              onChange={(e) => setTrialTrainerId(e.target.value)}
              options={gymTrainers.map((t) => ({ label: t.name, value: t.id }))}
            />
            <SelectField
              value={trialCat}
              onChange={(e) => setTrialCat(e.target.value as TrialBooking["workoutCategory"])}
              options={["Strength", "HIIT", "Yoga & Mobility", "Fat Loss Assessment", "Boxing"].map((c) => ({ label: c, value: c }))}
            />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setTrialOpen(false)}>Cancel</Button>
              <Button
                onClick={() => {
                  const tr = gymTrainers.find((t) => t.id === (trialTrainerId || gymTrainers[0]?.id));
                  addTrialBooking({
                    gymId: lead.gymId,
                    branchId: lead.branchId,
                    leadId: lead.id,
                    leadName: lead.fullName,
                    phone: lead.phone,
                    trialDate,
                    trialTime,
                    trainerId: tr?.id ?? "tr-1",
                    trainerName: tr?.name ?? "Coach",
                    workoutCategory: trialCat,
                    isPaid: false,
                    feeInr: 0,
                    status: "Scheduled",
                    notes: "Scheduled from lead profile.",
                  });
                  toast.success("Trial session scheduled");
                  setTrialOpen(false);
                }}
              >
                Confirm Trial
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Convert to Member Modal */}
      <Dialog open={convertOpen} onOpenChange={setConvertOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Convert Lead to Active Member</DialogTitle>
            <DialogDescription>
              Enroll {lead.fullName} into Member Management (checks phone/email to prevent duplicates).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 text-xs">
            <div className="space-y-1">
              <Label>Select Membership Plan</Label>
              <SelectField
                value={convertPlanId}
                onChange={(e) => setConvertPlanId(e.target.value)}
                options={gymPlans.map((p) => ({
                  label: `${p.name} (${formatINR(p.priceInr)})`,
                  value: p.id,
                }))}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setConvertOpen(false)}>Cancel</Button>
              <Button
                onClick={() => {
                  const res = convertLeadToMember(lead.id, convertPlanId || gymPlans[0]?.id);
                  toast.success(res.message);
                  setConvertOpen(false);
                  router.push("/members");
                }}
              >
                <UserPlus className="h-3.5 w-3.5" />
                Convert &amp; Open Members
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
