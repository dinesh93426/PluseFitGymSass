"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Eye, MessageSquare, RefreshCw } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { MembershipBadge } from "@/components/members/membership-badge";
import { getRemainingDays } from "./membership-stats";
import { Member } from "@/types/gym";
import { formatDate, formatINR, getInitials } from "@/lib/format";
import { cn } from "@/lib/utils";

type ExpirySegment = "expired" | "today" | "3d" | "7d" | "15d" | "30d";

const SEGMENTS: { key: ExpirySegment; label: string }[] = [
  { key: "expired", label: "Expired" },
  { key: "today", label: "Expiring Today" },
  { key: "3d", label: "In 3 Days" },
  { key: "7d", label: "In 7 Days" },
  { key: "15d", label: "In 15 Days" },
  { key: "30d", label: "In 30 Days" },
];

function matchExpiry(m: Member, seg: ExpirySegment): boolean {
  const rem = getRemainingDays(m.planEndDate);
  if (seg === "expired") return rem < 0 || m.status === "Expired";
  if (seg === "today") return rem === 0 && m.status !== "Expired";
  if (seg === "3d") return rem >= 0 && rem <= 3 && m.status !== "Expired";
  if (seg === "7d") return rem >= 0 && rem <= 7 && m.status !== "Expired";
  if (seg === "15d") return rem >= 0 && rem <= 15 && m.status !== "Expired";
  return rem >= 0 && rem <= 30 && m.status !== "Expired";
}

export function ExpiryTimeline({
  members,
  getBranchName,
  onRenew,
  onSendReminder,
}: {
  members: Member[];
  getBranchName: (id: string) => string;
  onRenew: (m: Member) => void;
  onSendReminder: (m: Member) => void;
}) {
  const [segment, setSegment] = useState<ExpirySegment>("7d");

  const counts = useMemo(() => {
    return SEGMENTS.reduce((acc, s) => {
      acc[s.key] = members.filter((m) => matchExpiry(m, s.key)).length;
      return acc;
    }, {} as Record<ExpirySegment, number>);
  }, [members]);

  const list = useMemo(
    () =>
      members
        .filter((m) => matchExpiry(m, segment))
        .sort((a, b) => a.planEndDate.localeCompare(b.planEndDate)),
    [members, segment]
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {SEGMENTS.map((seg) => {
          const active = segment === seg.key;
          return (
            <button
              key={seg.key}
              type="button"
              onClick={() => setSegment(seg.key)}
              className={cn(
                "inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                active
                  ? "border-[#075B55] bg-[#E8F3EF] text-[#075B55]"
                  : "border-[#E4EAE5] bg-white text-[#84918D] hover:bg-[#EEF2EA]"
              )}
            >
              <span>{seg.label}</span>
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.2 text-[10px] font-semibold tabular-nums",
                  active ? "bg-[#075B55] text-white" : "bg-[#EEF2EA] text-[#84918D]"
                )}
              >
                {counts[seg.key]}
              </span>
            </button>
          );
        })}
      </div>

      {list.length === 0 ? (
        <Card className="p-10 text-center text-xs text-[#84918D]">
          No memberships fall in this expiry window.
        </Card>
      ) : (
        <div className="space-y-3">
          {list.map((m) => {
            const rem = getRemainingDays(m.planEndDate);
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
                      </div>
                      <p className="text-xs text-[#84918D]">
                        Plan: <strong>{m.currentPlanName}</strong> · Expiry:{" "}
                        <strong className="font-mono">{formatDate(m.planEndDate)}</strong> (
                        <span className={rem < 0 ? "text-[#D96C6C]" : "text-[#B88D1B]"}>
                          {rem < 0 ? `${Math.abs(rem)}d ago` : rem === 0 ? "Today" : `in ${rem}d`}
                        </span>
                        ) · {getBranchName(m.branchId)}
                      </p>
                      <p className="text-[11px] text-[#84918D]">
                        Previous cycles: <strong>{m.membershipHistory.length}</strong> · Outstanding:{" "}
                        <strong className={m.pendingDue > 0 ? "text-[#D96C6C]" : "text-[#202C2B]"}>
                          {formatINR(m.pendingDue)}
                        </strong>
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Link href={`/members/${m.id}`}>
                      <Button size="sm" variant="outline">
                        <Eye className="h-3.5 w-3.5" />
                        View Member
                      </Button>
                    </Link>
                    <Button size="sm" variant="outline" onClick={() => onSendReminder(m)}>
                      <MessageSquare className="h-3.5 w-3.5 text-[#27845C]" />
                      Send Reminder
                    </Button>
                    <Button size="sm" onClick={() => onRenew(m)}>
                      <RefreshCw className="h-3.5 w-3.5" />
                      Renew
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
