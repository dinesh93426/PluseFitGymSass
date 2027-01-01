"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Calendar, Check, MessageSquare, Plus } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SelectField } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { StatusBadge } from "@/components/shared/status-badge";
import { useGymStore } from "@/store/useGymStore";
import { Lead, LeadFollowUp } from "@/types/gym";
import { getLocalYmd } from "@/lib/format";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

type FollowUpTab = "today" | "overdue" | "upcoming" | "completed";

export function FollowUpsView({
  followUps,
  leads,
  staffNames,
}: {
  followUps: LeadFollowUp[];
  leads: Lead[];
  staffNames: string[];
}) {
  const addFollowUp = useGymStore((s) => s.addFollowUp);
  const rescheduleFollowUp = useGymStore((s) => s.rescheduleFollowUp);
  const completeFollowUp = useGymStore((s) => s.completeFollowUp);
  const sendQuickWhatsApp = useGymStore((s) => s.sendQuickWhatsApp);

  const [tab, setTab] = useState<FollowUpTab>("today");
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [rescheduleTarget, setRescheduleTarget] = useState<LeadFollowUp | null>(null);
  const todayYmd = getLocalYmd();
  const [rescheduleAt, setRescheduleAt] = useState(`${getLocalYmd(1)} 11:00`);

  const [leadId, setLeadId] = useState(leads[0]?.id ?? "");
  const [assignedTo, setAssignedTo] = useState(staffNames[0] ?? "Priya Menon");
  const [scheduledDate, setScheduledDate] = useState(todayYmd);
  const [scheduledTime, setScheduledTime] = useState("17:30");
  const [fuType, setFuType] = useState<LeadFollowUp["type"]>("WhatsApp");
  const [notes, setNotes] = useState("");

  const counts = useMemo(
    () => ({
      today: followUps.filter((f) => f.status !== "Completed" && f.scheduledAt.startsWith(todayYmd)).length,
      overdue: followUps.filter((f) => f.status === "Overdue" || (f.status === "Pending" && f.scheduledAt < todayYmd)).length,
      upcoming: followUps.filter((f) => f.status === "Pending" && f.scheduledAt > `${todayYmd} 23:59`).length,
      completed: followUps.filter((f) => f.status === "Completed").length,
    }),
    [followUps, todayYmd]
  );

  const filtered = useMemo(() => {
    return followUps.filter((f) => {
      if (tab === "today") return f.status !== "Completed" && f.scheduledAt.startsWith(todayYmd);
      if (tab === "overdue") return f.status === "Overdue" || (f.status === "Pending" && f.scheduledAt < todayYmd);
      if (tab === "upcoming") return f.status === "Pending" && f.scheduledAt > `${todayYmd} 23:59`;
      return f.status === "Completed";
    });
  }, [followUps, tab, todayYmd]);

  const handleSchedule = (e: React.FormEvent) => {
    e.preventDefault();
    const lead = leads.find((l) => l.id === (leadId || leads[0]?.id));
    if (!lead) return;
    addFollowUp({
      gymId: lead.gymId,
      branchId: lead.branchId,
      leadId: lead.id,
      leadName: lead.fullName,
      phone: lead.phone,
      assignedTo,
      scheduledAt: `${scheduledDate} ${scheduledTime}`,
      type: fuType,
      status: scheduledDate < todayYmd ? "Overdue" : "Pending",
      notes,
    });
    toast.success(`Scheduled ${fuType} follow-up for ${lead.fullName}`);
    setNotes("");
    setScheduleOpen(false);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {(
            [
              { key: "today", label: "Today's Follow-ups" },
              { key: "overdue", label: "Overdue" },
              { key: "upcoming", label: "Upcoming" },
              { key: "completed", label: "Completed" },
            ] as const
          ).map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={cn(
                "inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                tab === t.key
                  ? "border-[#075B55] bg-[#E8F3EF] text-[#075B55]"
                  : "border-[#E4EAE5] bg-white text-[#84918D] hover:bg-[#EEF2EA]"
              )}
            >
              <span>{t.label}</span>
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.2 text-[10px] font-semibold tabular-nums",
                  tab === t.key ? "bg-[#075B55] text-white" : "bg-[#EEF2EA] text-[#84918D]"
                )}
              >
                {counts[t.key]}
              </span>
            </button>
          ))}
        </div>

        <Button size="sm" onClick={() => setScheduleOpen(true)}>
          <Plus className="h-3.5 w-3.5" />
          Schedule Follow-up
        </Button>
      </div>

      {filtered.length === 0 ? (
        <Card className="p-12 text-center text-xs text-[#84918D]">
          No follow-ups in this segment.
        </Card>
      ) : (
        <div className="space-y-3">
          {filtered.map((f) => (
            <Card key={f.id} className="p-4">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/crm/${f.leadId}`} className="text-sm font-semibold text-[#202C2B] hover:text-[#075B55]">
                      {f.leadName}
                    </Link>
                    <span className="font-mono text-xs text-[#84918D]">{f.phone}</span>
                    <StatusBadge status={f.status} />
                    <span className="rounded bg-[#EEF2EA] px-2 py-0.5 text-[10px] font-medium text-[#202C2B]">
                      {f.type}
                    </span>
                  </div>
                  <p className="text-xs text-[#84918D]">
                    Scheduled: <strong className="font-mono text-[#202C2B]">{f.scheduledAt}</strong> · Staff:{" "}
                    <strong>{f.assignedTo}</strong>
                  </p>
                  <p className="text-xs text-[#84918D]">{f.notes}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      sendQuickWhatsApp(
                        f.leadName,
                        f.phone,
                        `Hi ${f.leadName}, checking in regarding your gym membership & trial pass!`,
                        "CRM Follow-up (Simulated)"
                      );
                      toast.success(`Simulated WhatsApp reminder sent to ${f.leadName}`);
                    }}
                  >
                    <MessageSquare className="h-3.5 w-3.5 text-[#27845C]" />
                    WhatsApp
                  </Button>
                  {f.status !== "Completed" && (
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setRescheduleTarget(f);
                          setRescheduleAt(f.scheduledAt);
                        }}
                      >
                        <Calendar className="h-3.5 w-3.5" />
                        Reschedule
                      </Button>
                      <Button
                        size="sm"
                        onClick={() => {
                          completeFollowUp(f.id);
                          toast.success(`Marked follow-up for ${f.leadName} completed`);
                        }}
                      >
                        <Check className="h-3.5 w-3.5" />
                        Complete
                      </Button>
                    </>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Schedule Modal */}
      <Dialog open={scheduleOpen} onOpenChange={setScheduleOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Schedule Lead Follow-up</DialogTitle>
            <DialogDescription>Set date, time, channel, and counselor notes.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSchedule} className="space-y-3 text-xs">
            <div className="space-y-1">
              <Label>Select Lead</Label>
              <SelectField
                value={leadId || leads[0]?.id || ""}
                onChange={(e) => setLeadId(e.target.value)}
                options={leads.map((l) => ({ label: `${l.fullName} (${l.stage})`, value: l.id }))}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Follow-up Type</Label>
                <SelectField
                  value={fuType}
                  onChange={(e) => setFuType(e.target.value as LeadFollowUp["type"])}
                  options={["Phone Call", "WhatsApp", "SMS", "In-person Visit", "Email"].map((t) => ({
                    label: t,
                    value: t,
                  }))}
                />
              </div>
              <div className="space-y-1">
                <Label>Assigned Staff</Label>
                <SelectField
                  value={assignedTo}
                  onChange={(e) => setAssignedTo(e.target.value)}
                  options={staffNames.map((s) => ({ label: s, value: s }))}
                />
              </div>
              <div className="space-y-1">
                <Label>Date</Label>
                <Input type="date" value={scheduledDate} onChange={(e) => setScheduledDate(e.target.value)} required />
              </div>
              <div className="space-y-1">
                <Label>Time</Label>
                <Input type="time" value={scheduledTime} onChange={(e) => setScheduledTime(e.target.value)} required />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Notes</Label>
              <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} required />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setScheduleOpen(false)}>Cancel</Button>
              <Button type="submit">Schedule</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Reschedule Modal */}
      <Dialog open={!!rescheduleTarget} onOpenChange={(o) => !o && setRescheduleTarget(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Reschedule Follow-up</DialogTitle>
            <DialogDescription>{rescheduleTarget?.leadName}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <Label>New Date &amp; Time (YYYY-MM-DD HH:mm)</Label>
            <Input value={rescheduleAt} onChange={(e) => setRescheduleAt(e.target.value)} />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setRescheduleTarget(null)}>Cancel</Button>
              <Button
                onClick={() => {
                  if (rescheduleTarget) {
                    rescheduleFollowUp(rescheduleTarget.id, rescheduleAt);
                    toast.success("Follow-up rescheduled");
                    setRescheduleTarget(null);
                  }
                }}
              >
                Save
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
