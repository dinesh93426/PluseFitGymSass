"use client";

import React, { useMemo, useState } from "react";
import { Bell, Check, CheckCheck } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { SelectField } from "@/components/ui/select";
import { useGymStore } from "@/store/useGymStore";
import { Member } from "@/types/gym";
import { toast } from "sonner";

export function PortalNotifications({ member }: { member: Member }) {
  const memberNotifItems = useGymStore((s) => s.memberNotifItems);
  const markMemberNotifRead = useGymStore((s) => s.markMemberNotifRead);
  const markAllMemberNotifsRead = useGymStore((s) => s.markAllMemberNotifsRead);

  const [typeFilter, setTypeFilter] = useState("All");

  const items = useMemo(
    () =>
      memberNotifItems.filter(
        (n) =>
          (n.memberId === member.id || n.type === "Announcement" || n.type === "Promo") &&
          (typeFilter === "All" || n.type === typeFilter)
      ),
    [memberNotifItems, member.id, typeFilter]
  );

  const unread = items.filter((i) => !i.read).length;

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex items-center gap-3">
            <div className="w-48">
              <SelectField
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                options={[
                  { label: "All Types", value: "All" },
                  { label: "Expiry", value: "Expiry" },
                  { label: "Payment", value: "Payment" },
                  { label: "Class", value: "Class" },
                  { label: "Workout", value: "Workout" },
                  { label: "Trainer", value: "Trainer" },
                  { label: "Announcement", value: "Announcement" },
                  { label: "Promo", value: "Promo" },
                ]}
              />
            </div>
            <span className="text-xs text-[#84918D]">{unread} unread</span>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              markAllMemberNotifsRead(member.id);
              toast.success("All notifications marked as read");
            }}
          >
            <CheckCheck className="h-4 w-4" />
            Mark All Read
          </Button>
        </CardContent>
      </Card>

      <div className="space-y-2.5">
        {items.length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center text-xs text-[#84918D]">
              No notifications in this category.
            </CardContent>
          </Card>
        ) : (
          items.map((n) => (
            <Card key={n.id} className={!n.read ? "border-[#A8D5C8] bg-[#E8F3EF]/40" : ""}>
              <CardContent className="flex flex-wrap items-start justify-between gap-3 p-4 text-xs">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Bell className="h-3.5 w-3.5 text-[#075B55]" />
                    <span className="font-semibold text-[#202C2B]">{n.title}</span>
                    <Badge variant="neutral">{n.type}</Badge>
                    {!n.read ? <Badge variant="default">Unread</Badge> : null}
                  </div>
                  <p className="text-[#84918D]">{n.body}</p>
                  <p className="text-[10px] text-[#A3ADA8]">{n.timestamp}</p>
                </div>
                {!n.read && (
                  <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => markMemberNotifRead(n.id)}>
                    <Check className="h-3.5 w-3.5" />
                    Mark read
                  </Button>
                )}
              </CardContent>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
