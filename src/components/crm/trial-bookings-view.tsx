"use client";

import React, { useState } from "react";
import Link from "next/link";
import { CalendarDays, List, Plus, UserPlus } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SelectField } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { StatusBadge } from "@/components/shared/status-badge";
import { useGymStore } from "@/store/useGymStore";
import { Lead, MembershipPlan, Trainer, TrialBooking } from "@/types/gym";
import { formatDate, formatINR, getLocalYmd } from "@/lib/format";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

export function TrialBookingsView({
  trialBookings,
  leads,
  trainers,
  plans,
}: {
  trialBookings: TrialBooking[];
  leads: Lead[];
  trainers: Trainer[];
  plans: MembershipPlan[];
}) {
  const addTrialBooking = useGymStore((s) => s.addTrialBooking);
  const updateTrialStatus = useGymStore((s) => s.updateTrialStatus);
  const convertLeadToMember = useGymStore((s) => s.convertLeadToMember);

  const [view, setView] = useState<"list" | "calendar">("list");
  const [bookOpen, setBookOpen] = useState(false);
  const [feedbackTarget, setFeedbackTarget] = useState<TrialBooking | null>(null);
  const [feedbackText, setFeedbackText] = useState("");
  const [convertLeadTarget, setConvertLeadTarget] = useState<TrialBooking | null>(null);
  const [convertPlanId, setConvertPlanId] = useState(plans[0]?.id ?? "");

  const [leadId, setLeadId] = useState(leads[0]?.id ?? "");
  const [trialDate, setTrialDate] = useState(() => getLocalYmd(2));
  const [trialTime, setTrialTime] = useState("08:00 AM");
  const [trainerId, setTrainerId] = useState(trainers[0]?.id ?? "");
  const [category, setCategory] = useState<TrialBooking["workoutCategory"]>("Strength");
  const [isPaid, setIsPaid] = useState(false);
  const [feeInr, setFeeInr] = useState(499);
  const [notes, setNotes] = useState("");

  const handleBook = (e: React.FormEvent) => {
    e.preventDefault();
    const lead = leads.find((l) => l.id === (leadId || leads[0]?.id));
    const trainer = trainers.find((t) => t.id === (trainerId || trainers[0]?.id));
    if (!lead || !trainer) return;
    addTrialBooking({
      gymId: lead.gymId,
      branchId: lead.branchId,
      leadId: lead.id,
      leadName: lead.fullName,
      phone: lead.phone,
      trialDate,
      trialTime,
      trainerId: trainer.id,
      trainerName: trainer.name,
      workoutCategory: category,
      isPaid,
      feeInr: isPaid ? feeInr : 0,
      status: "Scheduled",
      notes,
    });
    toast.success(`Scheduled ${isPaid ? "Paid" : "Free"} trial for ${lead.fullName}`);
    setNotes("");
    setBookOpen(false);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-0.5 text-xs font-medium">
          <button
            type="button"
            onClick={() => setView("list")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-3 py-1 cursor-pointer",
              view === "list" ? "bg-white text-[#202C2B] shadow-xs" : "text-[#84918D]"
            )}
          >
            <List className="h-3.5 w-3.5" />
            List View
          </button>
          <button
            type="button"
            onClick={() => setView("calendar")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-3 py-1 cursor-pointer",
              view === "calendar" ? "bg-white text-[#202C2B] shadow-xs" : "text-[#84918D]"
            )}
          >
            <CalendarDays className="h-3.5 w-3.5" />
            Calendar View
          </button>
        </div>

        <Button size="sm" onClick={() => setBookOpen(true)}>
          <Plus className="h-3.5 w-3.5" />
          Schedule Trial Session
        </Button>
      </div>

      {view === "list" ? (
        <div className="space-y-3">
          {trialBookings.map((tb) => (
            <Card key={tb.id} className="p-4">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/crm/${tb.leadId}`} className="text-sm font-semibold text-[#202C2B] hover:text-[#075B55]">
                      {tb.leadName}
                    </Link>
                    <StatusBadge status={tb.status} />
                    <span className="rounded bg-[#E8F3EF] px-2 py-0.5 text-[10px] font-semibold text-[#075B55]">
                      {tb.isPaid ? `Paid Trial (${formatINR(tb.feeInr)})` : "Free Trial"}
                    </span>
                  </div>
                  <p className="text-xs text-[#84918D]">
                    <strong className="font-mono text-[#202C2B]">{formatDate(tb.trialDate)} · {tb.trialTime}</strong> · Coach{" "}
                    <strong>{tb.trainerName}</strong> · {tb.workoutCategory}
                  </p>
                  {tb.feedback && <p className="text-xs text-[#27845C]">Feedback: {tb.feedback}</p>}
                  {tb.notes && <p className="text-xs text-[#84918D]">{tb.notes}</p>}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <SelectField
                    aria-label="Update trial status"
                    value={tb.status}
                    onChange={(e) => {
                      const next = e.target.value as TrialBooking["status"];
                      if (next === "Completed") {
                        setFeedbackTarget(tb);
                        setFeedbackText(tb.feedback ?? "Enjoyed session; ready for membership quote.");
                      } else {
                        updateTrialStatus(tb.id, next);
                        toast.info(`Trial updated to ${next}`);
                      }
                    }}
                    options={["Scheduled", "Confirmed", "Completed", "Cancelled", "No-show"].map((s) => ({
                      label: s,
                      value: s,
                    }))}
                    className="h-8 w-36 text-xs"
                  />
                  {tb.status === "Completed" && (
                    <Button
                      size="sm"
                      onClick={() => {
                        setConvertPlanId(plans[0]?.id ?? "");
                        setConvertLeadTarget(tb);
                      }}
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      Convert
                    </Button>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {[getLocalYmd(), getLocalYmd(1), getLocalYmd(2)].map((dateKey) => {
            const items = trialBookings.filter((t) => t.trialDate === dateKey);
            return (
              <Card key={dateKey}>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm">{formatDate(dateKey)}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-xs">
                  {items.length === 0 ? (
                    <p className="text-[#A3ADA8]">No trials scheduled.</p>
                  ) : (
                    items.map((tb) => (
                      <div key={tb.id} className="rounded-lg border border-[#E4EAE5] p-2.5 space-y-1">
                        <div className="flex justify-between font-semibold">
                          <span>{tb.trialTime} · {tb.leadName}</span>
                          <StatusBadge status={tb.status} />
                        </div>
                        <p className="text-[#84918D]">Coach {tb.trainerName} · {tb.workoutCategory}</p>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Schedule Trial Modal */}
      <Dialog open={bookOpen} onOpenChange={setBookOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Schedule Trial Session</DialogTitle>
            <DialogDescription>Book a free or paid 1-on-1 club trial for a lead.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleBook} className="space-y-3 text-xs">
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
                <Label>Date</Label>
                <Input type="date" value={trialDate} onChange={(e) => setTrialDate(e.target.value)} required />
              </div>
              <div className="space-y-1">
                <Label>Time Slot</Label>
                <Input value={trialTime} onChange={(e) => setTrialTime(e.target.value)} placeholder="07:30 AM" required />
              </div>
              <div className="space-y-1">
                <Label>Assign Trainer</Label>
                <SelectField
                  value={trainerId || trainers[0]?.id || ""}
                  onChange={(e) => setTrainerId(e.target.value)}
                  options={trainers.map((t) => ({ label: t.name, value: t.id }))}
                />
              </div>
              <div className="space-y-1">
                <Label>Workout Category</Label>
                <SelectField
                  value={category}
                  onChange={(e) => setCategory(e.target.value as TrialBooking["workoutCategory"])}
                  options={["Strength", "HIIT", "Yoga & Mobility", "Fat Loss Assessment", "Boxing"].map((c) => ({
                    label: c,
                    value: c,
                  }))}
                />
              </div>
            </div>
            <div className="flex items-center justify-between rounded-lg border border-[#E4EAE5] p-2.5">
              <span className="font-medium">Paid Trial Pass?</span>
              <Switch checked={isPaid} onCheckedChange={setIsPaid} />
            </div>
            {isPaid && (
              <div className="space-y-1">
                <Label>Trial Fee (₹)</Label>
                <Input type="number" value={feeInr} onChange={(e) => setFeeInr(Number(e.target.value))} />
              </div>
            )}
            <div className="space-y-1">
              <Label>Notes</Label>
              <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setBookOpen(false)}>Cancel</Button>
              <Button type="submit">Confirm Trial</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Complete Trial Feedback Modal */}
      <Dialog open={!!feedbackTarget} onOpenChange={(o) => !o && setFeedbackTarget(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Trial Feedback — {feedbackTarget?.leadName}</DialogTitle>
            <DialogDescription>Save trainer observations before closing membership.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <Textarea value={feedbackText} onChange={(e) => setFeedbackText(e.target.value)} rows={3} />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setFeedbackTarget(null)}>Cancel</Button>
              <Button
                onClick={() => {
                  if (feedbackTarget) {
                    updateTrialStatus(feedbackTarget.id, "Completed", feedbackText);
                    toast.success("Trial marked Completed & feedback saved");
                    setFeedbackTarget(null);
                  }
                }}
              >
                Mark Completed
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Convert Trial Lead Modal */}
      <Dialog open={!!convertLeadTarget} onOpenChange={(o) => !o && setConvertLeadTarget(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Convert to Member</DialogTitle>
            <DialogDescription>Enroll {convertLeadTarget?.leadName} on an active plan.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <SelectField
              value={convertPlanId}
              onChange={(e) => setConvertPlanId(e.target.value)}
              options={plans.map((p) => ({ label: `${p.name} (${formatINR(p.priceInr)})`, value: p.id }))}
            />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setConvertLeadTarget(null)}>Cancel</Button>
              <Button
                onClick={() => {
                  if (convertLeadTarget) {
                    const res = convertLeadToMember(convertLeadTarget.leadId, convertPlanId || plans[0]?.id);
                    toast.success(res.message);
                    setConvertLeadTarget(null);
                  }
                }}
              >
                Confirm Conversion
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
