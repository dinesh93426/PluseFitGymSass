"use client";

import React, { useState } from "react";
import {
  CalendarClock,
  CreditCard,
  MessageSquare,
  PhoneCall,
  Plus,
  RefreshCw,
  StickyNote,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { MemberActivityItem } from "@/types/gym";
import { toast } from "sonner";

const ICON_TONE: Record<MemberActivityItem["type"], { icon: typeof StickyNote; cls: string }> = {
  Note: { icon: StickyNote, cls: "bg-[#EEF2EA] text-[#202C2B]" },
  "Follow-up": { icon: PhoneCall, cls: "bg-[#FAF3D4] text-[#B45309]" },
  Communication: { icon: MessageSquare, cls: "bg-[#EBF3F8] text-[#4D7FA4]" },
  Payment: { icon: CreditCard, cls: "bg-[#E8F3EF] text-[#27845C]" },
  Attendance: { icon: CalendarClock, cls: "bg-[#EEF2EA] text-[#202C2B]" },
  Membership: { icon: RefreshCw, cls: "bg-[#E8F3EF] text-[#075B55]" },
};

export function MemberActivityTimeline({
  activities,
  onAddActivity,
}: {
  activities: MemberActivityItem[];
  onAddActivity: (title: string, description: string, type: MemberActivityItem["type"]) => void;
}) {
  const [type, setType] = useState<MemberActivityItem["type"]>("Note");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !description.trim()) return;
    onAddActivity(title.trim(), description.trim(), type);
    toast.success(`${type} added to member timeline`);
    setTitle("");
    setDescription("");
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <Card className="lg:col-span-5 h-fit">
        <CardHeader>
          <CardTitle>Log Note or Follow-up</CardTitle>
          <CardDescription>Record desk interactions, calls, or WhatsApp outreach</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-3">
            <SelectField
              aria-label="Activity type"
              value={type}
              onChange={(e) => setType(e.target.value as MemberActivityItem["type"])}
              options={[
                { label: "Staff Note", value: "Note" },
                { label: "Follow-up Call", value: "Follow-up" },
                { label: "Communication Log", value: "Communication" },
              ]}
            />
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Summary title (e.g. Renewal call completed)"
              required
            />
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Details of conversation, commitment date, or coach feedback..."
              rows={3}
              required
            />
            <Button type="submit" size="sm" className="w-full">
              <Plus className="h-3.5 w-3.5" />
              Add to Timeline
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card className="lg:col-span-7">
        <CardHeader>
          <CardTitle>Notes &amp; Activity History</CardTitle>
          <CardDescription>Chronological record of staff notes, communications, and renewals</CardDescription>
        </CardHeader>
        <CardContent>
          {activities.length === 0 ? (
            <p className="py-8 text-center text-xs text-[#84918D]">
              No notes or activity logs recorded yet.
            </p>
          ) : (
            <div className="relative space-y-4 before:absolute before:left-[15px] before:top-2 before:bottom-2 before:w-px before:bg-[#E4EAE5]">
              {activities.map((item) => {
                const cfg = ICON_TONE[item.type] ?? ICON_TONE.Note;
                const Icon = cfg.icon;
                return (
                  <div key={item.id} className="relative flex items-start gap-3">
                    <div
                      className={`relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white shadow-xs ${cfg.cls}`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                    </div>
                    <div className="min-w-0 flex-1 rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-[#202C2B]">{item.title}</span>
                          <Badge variant="neutral">{item.type}</Badge>
                        </div>
                        <span className="text-[11px] text-[#A3ADA8]">{item.timestamp}</span>
                      </div>
                      <p className="mt-1 text-xs text-[#84918D]">{item.description}</p>
                      <p className="mt-1.5 text-[10px] font-medium text-[#84918D]">
                        Logged by {item.actor}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
