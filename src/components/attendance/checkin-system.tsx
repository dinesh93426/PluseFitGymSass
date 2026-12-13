"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  Fingerprint,
  IdCard,
  QrCode,
  Search,
  ShieldAlert,
  UserCheck,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { MembershipBadge } from "@/components/members/membership-badge";
import { useGymStore } from "@/store/useGymStore";
import { AttendanceLog, Member } from "@/types/gym";
import { formatDate, formatINR, getInitials } from "@/lib/format";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

type CheckInTab = "qr" | "manual" | "id" | "rfid" | "biometric";

export function CheckInSystemView({
  members,
  attendance,
  defaultDeviceId,
}: {
  members: Member[];
  attendance: AttendanceLog[];
  defaultDeviceId?: string;
}) {
  const recordCheckIn = useGymStore((s) => s.recordCheckIn);

  const [mode, setMode] = useState<CheckInTab>("qr");
  const [searchText, setSearchText] = useState("");
  const [selectedMemberId, setSelectedMemberId] = useState<string>(members[0]?.id ?? "");
  const [allowOverride, setAllowOverride] = useState(false);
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
    return attendance.some(
      (a) =>
        a.memberId === activeMember.id &&
        a.status === "Granted" &&
        !a.checkOutTime &&
        a.checkInTime.startsWith("2026-12-11")
    );
  }, [attendance, activeMember]);

  const modeToMethod: Record<CheckInTab, AttendanceLog["method"]> = {
    qr: "QR Scan",
    manual: "Manual Desk",
    id: "Manual Desk",
    rfid: "RFID Card",
    biometric: "Biometric Face-ID",
  };

  const executeCheckIn = (memberId: string, method: AttendanceLog["method"]) => {
    const res = recordCheckIn(memberId, method, defaultDeviceId, { override: allowOverride });
    setResultBanner(res);
    if (res.granted) {
      toast.success(res.message);
      if (res.warning) toast.warning(res.warning);
      setAllowOverride(false);
    } else {
      toast.error(res.message);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left: Check-In Mode & Scanner */}
      <Card className="lg:col-span-6">
        <CardHeader>
          <CardTitle>Member Check-In Terminal (Simulated)</CardTitle>
          <CardDescription>
            Choose a simulated check-in method — QR, Manual Search, Membership ID, RFID, or Biometric
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { key: "qr", label: "QR Code", icon: QrCode },
                { key: "manual", label: "Manual Search", icon: Search },
                { key: "id", label: "Membership ID", icon: IdCard },
                { key: "rfid", label: "RFID (Demo)", icon: CreditCard },
                { key: "biometric", label: "Biometric (Demo)", icon: Fingerprint },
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

          {mode === "qr" && (
            <div className="rounded-xl border border-dashed border-[#075B55]/60 bg-[#FFFFFF] p-6 text-center space-y-3">
              <div className="mx-auto flex h-28 w-28 items-center justify-center rounded-2xl border-2 border-[#075B55] bg-white shadow-xs">
                <QrCode className="h-14 w-14 text-[#202C2B]" />
              </div>
              <div>
                <p className="text-xs font-semibold text-[#202C2B]">Simulated QR Scanner Viewport</p>
                <p className="text-[11px] text-[#84918D]">
                  Demo simulation only — select a member pass or enter code below to simulate scan
                </p>
              </div>
            </div>
          )}

          {mode === "rfid" && (
            <div className="rounded-xl border border-[#E4EAE5] bg-[#EEF2EA] p-5 text-center space-y-2">
              <CreditCard className="mx-auto h-10 w-10 text-[#075B55]" />
              <p className="text-xs font-semibold text-[#202C2B]">RFID Reader Demo Interface</p>
              <p className="text-[11px] text-[#84918D]">Simulated 13.56 MHz RFID tap — select a member on the right to simulate card tap.</p>
            </div>
          )}

          {mode === "biometric" && (
            <div className="rounded-xl border border-[#E4EAE5] bg-[#EEF2EA] p-5 text-center space-y-2">
              <Fingerprint className="mx-auto h-10 w-10 text-[#27845C]" />
              <p className="text-xs font-semibold text-[#202C2B]">Biometric Face-ID / Fingerprint Demo</p>
              <p className="text-[11px] text-[#84918D]">Simulated eSSL terminal match — select a member to test verification.</p>
            </div>
          )}

          {/* Member Search / ID Lookup */}
          <div className="space-y-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#A3ADA8]" />
              <Input
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder={
                  mode === "id"
                    ? "Enter Member ID (e.g. IP-1042, IP-1203)..."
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
                  Authorized Staff Override (bypass duplicate or expired block for demo)
                </span>
                <Badge variant="neutral" className="ml-auto">Supervisor</Badge>
              </label>

              <Button
                className="w-full"
                onClick={() => executeCheckIn(activeMember.id, modeToMethod[mode])}
              >
                <UserCheck className="h-4 w-4" />
                Verify &amp; Check In ({modeToMethod[mode]})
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
        </CardContent>
      </Card>
    </div>
  );
}
