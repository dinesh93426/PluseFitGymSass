"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Fingerprint,
  IdCard,
  ScanFace,
  Search,
  ShieldAlert,
  UserCheck,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { MembershipBadge } from "@/components/members/membership-badge";
import { BiometricTerminal } from "@/components/attendance/biometric-terminal";
import { useGymStore } from "@/store/useGymStore";
import { attendanceService } from "@/services/attendance.service";
import { AttendanceLog, Branch, Member } from "@/types/gym";
import { formatDate, formatINR, getInitials } from "@/lib/format";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

type CheckInTab = "manual" | "id" | "fingerprint" | "face";

export function CheckInSystemView({
  members,
  attendance,
  branches = [],
}: {
  members: Member[];
  attendance: AttendanceLog[];
  branches?: Branch[];
}) {
  const hydrateFromBackend = useGymStore((s) => s.hydrateFromBackend);

  const [mode, setMode] = useState<CheckInTab>("manual");
  const [searchText, setSearchText] = useState("");
  const [selectedMemberId, setSelectedMemberId] = useState<string>(members[0]?.id ?? "");
  const [allowOverride, setAllowOverride] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [resultBanner, setResultBanner] = useState<{
    granted: boolean;
    warning?: string;
    message: string;
  } | null>(null);

  const matchedMembers = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    if (!q) return members.slice(0, 6);
    return members.filter(
      (m) =>
        m.fullName.toLowerCase().includes(q) ||
        m.memberCode.toLowerCase().includes(q) ||
        m.phone.toLowerCase().includes(q)
    );
  }, [members, searchText]);

  const activeMember = useMemo(
    () => members.find((m) => m.id === selectedMemberId) ?? matchedMembers[0] ?? members[0],
    [members, selectedMemberId, matchedMembers]
  );

  const alreadyCheckedIn = useMemo(() => {
    if (!activeMember) return false;
    const todayKey = new Date().toDateString();
    return attendance.some(
      (a) =>
        a.memberId === activeMember.id &&
        a.status === "Granted" &&
        !a.checkOutTime &&
        new Date(a.checkInTime).toDateString() === todayKey
    );
  }, [attendance, activeMember]);

  const executeCheckIn = async () => {
    if (!activeMember) return;
    setIsSubmitting(true);
    try {
      await attendanceService.checkIn({
        memberId: activeMember.id,
        branchId: activeMember.branchId,
        method: "MANUAL_DESK",
        manualReason:
          mode === "id" ? "Membership ID verified at front desk" : "Member verified at front desk",
        overrideUsed: allowOverride,
      });
      setResultBanner({
        granted: true,
        message: `Check-in recorded for ${activeMember.fullName} (${activeMember.memberCode})`,
      });
      toast.success(`Checked in ${activeMember.fullName}`);
      setAllowOverride(false);
      await hydrateFromBackend();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not check in member";
      setResultBanner({ granted: false, message });
      toast.error(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2 rounded-xl border border-[#E4EAE5] bg-white p-3">
        {(
          [
            { key: "manual", label: "Manual Search", icon: Search },
            { key: "id", label: "Membership ID", icon: IdCard },
            { key: "fingerprint", label: "Fingerprint Scan", icon: Fingerprint },
            { key: "face", label: "Face Recognition", icon: ScanFace },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setMode(t.key)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                mode === t.key
                  ? "border-[#075B55] bg-[#E8F3EF] text-[#075B55]"
                  : "border-[#E4EAE5] bg-white text-[#84918D] hover:bg-[#EEF2EA]"
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {mode === "fingerprint" || mode === "face" ? (
        <BiometricTerminal
          mode={mode}
          branches={branches}
          members={members}
          onRecorded={hydrateFromBackend}
        />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left: Check-In Mode & Scanner */}
          <Card className="lg:col-span-6">
            <CardHeader>
              <CardTitle>Member Check-In Terminal</CardTitle>
              <CardDescription>
                Verify the member against your live membership records before recording entry.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">

          {/* Member Search / ID Lookup */}
          <div className="space-y-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#A3ADA8]" />
              <Input
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder={
                  mode === "id"
                    ? "Enter member ID..."
                    : "Search member by name, ID, or phone..."
                }
                className="pl-9"
              />
            </div>

            <div className="max-h-48 space-y-1.5 overflow-y-auto rounded-lg border border-[#E4EAE5] p-2">
              {matchedMembers.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setSelectedMemberId(m.id);
                    setResultBanner(null);
                  }}
                  className={cn(
                    "flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs transition-colors cursor-pointer",
                    activeMember?.id === m.id ? "bg-[#E8F3EF] text-[#075B55]" : "hover:bg-[#EEF2EA]"
                  )}
                >
                  <span className="font-medium">
                    {m.fullName} <span className="font-mono text-[#84918D]">({m.memberCode})</span>
                  </span>
                  <MembershipBadge status={m.status} />
                </button>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Right: Verification & Check-In Confirmation */}
      <Card className="lg:col-span-6">
        <CardHeader>
          <CardTitle>Membership Verification &amp; Access Gate</CardTitle>
          <CardDescription>Validates status, expiry, duplicate check-ins &amp; pending dues</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 text-xs">
          {activeMember && (
            <>
              <div className="flex items-center justify-between rounded-xl border border-[#E4EAE5] bg-[#EEF2EA] p-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#075B55] text-sm font-bold text-white">
                    {getInitials(activeMember.fullName)}
                  </div>
                  <div>
                    <p className="text-sm font-bold text-[#202C2B]">{activeMember.fullName}</p>
                    <p className="font-mono text-[#84918D]">
                      {activeMember.memberCode} · {activeMember.phone}
                    </p>
                  </div>
                </div>
                <MembershipBadge status={activeMember.status} />
              </div>

              <div className="grid grid-cols-2 gap-3 rounded-xl border border-[#E4EAE5] p-3.5">
                <div>
                  <p className="text-[#84918D]">Plan</p>
                  <p className="font-semibold text-[#202C2B]">{activeMember.currentPlanName}</p>
                </div>
                <div>
                  <p className="text-[#84918D]">Expiry Date</p>
                  <p className="font-mono font-semibold">{formatDate(activeMember.planEndDate)}</p>
                </div>
                <div>
                  <p className="text-[#84918D]">Pending Balance</p>
                  <p className={activeMember.pendingDue > 0 ? "font-bold text-[#D96C6C]" : "font-semibold text-[#27845C]"}>
                    {formatINR(activeMember.pendingDue)}
                  </p>
                </div>
                <div>
                  <p className="text-[#84918D]">Today&apos;s Status</p>
                  <p className="font-semibold">
                    {alreadyCheckedIn ? "Already Inside Gym" : "Not Checked In"}
                  </p>
                </div>
              </div>

              {/* Validation Warnings */}
              {alreadyCheckedIn && (
                <div className="flex items-center gap-2 rounded-lg border border-[#F2D77A] bg-[#FAF3D4] p-3 text-[#B45309]">
                  <ShieldAlert className="h-4 w-4 shrink-0" />
                  <span>Duplicate Check-in Alert: Member is already checked in inside the gym.</span>
                </div>
              )}

              {(activeMember.status === "Expired" || activeMember.status === "Suspended" || activeMember.status === "Frozen") && (
                <div className="flex items-center gap-2 rounded-lg border border-[#D96C6C] bg-[#F9EBEB] p-3 text-[#D96C6C]">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>
                    Invalid Membership ({activeMember.status}). Gate will block entry unless staff override is enabled.
                  </span>
                </div>
              )}

              {activeMember.pendingDue > 0 && (
                <div className="flex items-center gap-2 rounded-lg border border-[#F2D77A] bg-[#FAF3D4] p-3 text-[#B45309]">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>Pending Payment Warning: {formatINR(activeMember.pendingDue)} balance due.</span>
                </div>
              )}

              {/* Staff Override Checkbox */}
              <label className="flex items-center gap-2 rounded-lg border border-[#E4EAE5] p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowOverride}
                  onChange={(e) => setAllowOverride(e.target.checked)}
                  className="h-4 w-4 accent-[#075B55]"
                />
                <span className="font-medium text-[#202C2B]">
                  Authorized Staff Override (subject to your role permissions)
                </span>
                <Badge variant="neutral" className="ml-auto">Supervisor approval</Badge>
              </label>

              <Button
                className="w-full"
                disabled={isSubmitting || alreadyCheckedIn}
                onClick={() => void executeCheckIn()}
              >
                <UserCheck className="h-4 w-4" />
                {isSubmitting ? "Recording Check-In…" : "Verify & Check In (Manual Desk)"}
              </Button>

              {resultBanner && (
                <div
                  className={`flex items-start gap-2 rounded-lg border p-3 font-medium ${
                    resultBanner.granted
                      ? "border-[#A8D5C8] bg-[#E8F3EF] text-[#27845C]"
                      : "border-[#D96C6C] bg-[#F9EBEB] text-[#D96C6C]"
                  }`}
                >
                  <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                  <div>
                    <p>{resultBanner.message}</p>
                    {resultBanner.warning && (
                      <p className="mt-0.5 text-[11px] text-[#B45309]">{resultBanner.warning}</p>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
          {!activeMember && (
            <p className="py-8 text-center text-xs text-[#84918D]">
              No live members are available for check-in.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
      )}
    </div>
  );
}
