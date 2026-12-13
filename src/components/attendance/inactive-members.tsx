"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Check, Eye, MessageSquare, StickyNote } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { MembershipBadge } from "@/components/members/membership-badge";
import { useGymStore } from "@/store/useGymStore";
import { Member, Trainer } from "@/types/gym";
import { formatDate, getInitials } from "@/lib/format";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

type InactiveTier = 7 | 15 | 30 | 60;

const TODAY = new Date("2026-12-11");

function daysSinceVisit(iso: string): number {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 0;
  return Math.max(0, Math.floor((TODAY.getTime() - d.getTime()) / (1000 * 60 * 60 * 24)));
}

export function InactiveMembersView({
  members,
  trainers,
}: {
  members: Member[];
  trainers: Trainer[];
}) {
  const contactedInactiveIds = useGymStore((s) => s.contactedInactiveIds);
  const markInactiveContacted = useGymStore((s) => s.markInactiveContacted);
  const sendQuickWhatsApp = useGymStore((s) => s.sendQuickWhatsApp);
  const addMemberNote = useGymStore((s) => s.addMemberNote);

  const [tier, setTier] = useState<InactiveTier>(7);
  const [noteTarget, setNoteTarget] = useState<Member | null>(null);
  const [noteTitle, setNoteTitle] = useState("Inactive Member Follow-up");
  const [noteBody, setNoteBody] = useState("");

  const trainerMap = useMemo(() => new Map(trainers.map((t) => [t.id, t.name])), [trainers]);

  const counts = useMemo(() => {
    const tiers: InactiveTier[] = [7, 15, 30, 60];
    return tiers.reduce((acc, t) => {
      acc[t] = members.filter((m) => daysSinceVisit(m.lastVisitDate) >= t).length;
      return acc;
    }, {} as Record<InactiveTier, number>);
  }, [members]);

  const inactiveList = useMemo(
    () =>
      members
        .filter((m) => daysSinceVisit(m.lastVisitDate) >= tier)
        .sort((a, b) => daysSinceVisit(b.lastVisitDate) - daysSinceVisit(a.lastVisitDate)),
    [members, tier]
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {([7, 15, 30, 60] as InactiveTier[]).map((t) => {
          const active = tier === t;
          return (
            <button
              key={t}
              type="button"
              onClick={() => setTier(t)}
              className={cn(
                "inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                active
                  ? "border-[#075B55] bg-[#E8F3EF] text-[#075B55]"
                  : "border-[#E4EAE5] bg-white text-[#84918D] hover:bg-[#EEF2EA]"
              )}
            >
              <span>No visit ≥ {t} days</span>
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.2 text-[10px] font-semibold tabular-nums",
                  active ? "bg-[#075B55] text-white" : "bg-[#EEF2EA] text-[#84918D]"
                )}
              >
                {counts[t]}
              </span>
            </button>
          );
        })}
      </div>

      {inactiveList.length === 0 ? (
        <Card className="p-12 text-center text-xs text-[#84918D]">
          No members have been absent for {tier}+ days in this branch.
        </Card>
      ) : (
        <div className="space-y-3">
          {inactiveList.map((m) => {
            const days = daysSinceVisit(m.lastVisitDate);
            const isContacted = contactedInactiveIds.includes(m.id);
            const trainerName = m.assignedTrainerId ? trainerMap.get(m.assignedTrainerId) : "Unassigned";

            return (
              <Card key={m.id} className="p-4">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#E8F3EF] text-xs font-bold text-[#075B55]">
                      {getInitials(m.fullName)}
                    </div>
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold text-[#202C2B]">{m.fullName}</p>
                        <span className="font-mono text-xs text-[#84918D]">{m.memberCode}</span>
                        <MembershipBadge status={m.status} />
                        <span className="rounded-full bg-[#F9EBEB] px-2 py-0.5 text-[10px] font-semibold text-[#D96C6C]">
                          Absent {days} days
                        </span>
                        {isContacted && (
                          <span className="rounded-full bg-[#E8F3EF] px-2 py-0.5 text-[10px] font-semibold text-[#27845C]">
                            Contacted
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#84918D]">
                        Last Visit: <strong className="text-[#202C2B]">{formatDate(m.lastVisitDate)}</strong> · Visits This Month:{" "}
                        <strong>{m.visitsThisMonth}</strong> · Trainer: <strong>{trainerName}</strong>
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Link href={`/attendance/${m.id}`}>
                      <Button size="sm" variant="outline">
                        <Eye className="h-3.5 w-3.5" />
                        View Member
                      </Button>
                    </Link>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        sendQuickWhatsApp(
                          m.fullName,
                          m.phone,
                          `Hi ${m.fullName}, we missed you at the gym! Reply YES to schedule a quick reset workout.`,
                          "Inactive Member Re-engagement"
                        );
                        markInactiveContacted(m.id);
                        toast.success(`Simulated WhatsApp reminder sent to ${m.fullName}`);
                      }}
                    >
                      <MessageSquare className="h-3.5 w-3.5 text-[#27845C]" />
                      WhatsApp
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setNoteTarget(m);
                        setNoteBody("");
                      }}
                    >
                      <StickyNote className="h-3.5 w-3.5" />
                      Add Note
                    </Button>
                    {!isContacted && (
                      <Button
                        size="sm"
                        onClick={() => {
                          markInactiveContacted(m.id);
                          toast.success(`Marked ${m.fullName} as contacted`);
                        }}
                      >
                        <Check className="h-3.5 w-3.5" />
                        Mark Contacted
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={!!noteTarget} onOpenChange={(o) => !o && setNoteTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Add Follow-up Note — {noteTarget?.fullName}</DialogTitle>
            <DialogDescription>Saves directly to the member&apos;s activity timeline.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <Input value={noteTitle} onChange={(e) => setNoteTitle(e.target.value)} />
            <Textarea
              value={noteBody}
              onChange={(e) => setNoteBody(e.target.value)}
              placeholder="Called member; travelling until Monday..."
              rows={3}
            />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setNoteTarget(null)}>Cancel</Button>
              <Button
                onClick={() => {
                  if (noteTarget && noteBody.trim()) {
                    addMemberNote(noteTarget.id, noteTitle, noteBody.trim(), "Follow-up");
                    markInactiveContacted(noteTarget.id);
                    toast.success("Follow-up note saved");
                    setNoteTarget(null);
                  }
                }}
              >
                Save Note
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
