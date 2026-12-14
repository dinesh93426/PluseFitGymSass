"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { Clock, Eye, LogOut, Search, Users } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select";
import { MembershipBadge } from "@/components/members/membership-badge";
import { useGymStore } from "@/store/useGymStore";
import { attendanceService } from "@/services/attendance.service";
import { AttendanceLog, Member, MembershipPlan } from "@/types/gym";
import { mapAttendance } from "@/lib/backend-mappers";
import { getInitials } from "@/lib/format";
import { toast } from "sonner";

function formatDurationMinutes(checkInIso: string, nowMs: number): string {
  const start = new Date(checkInIso).getTime();
  if (Number.isNaN(start)) return "—";
  const diffMin = Math.max(1, Math.floor((nowMs - start) / 60000));
  const hrs = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  return hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;
}

export function LiveAttendanceView({
  members,
  plans,
  organizationId,
  branchId,
  branchCount,
}: {
  members: Member[];
  plans: MembershipPlan[];
  organizationId: string;
  branchId?: string;
  branchCount: number;
}) {
  const hydrateFromBackend = useGymStore((s) => s.hydrateFromBackend);
  const [query, setQuery] = useState("");
  const [planFilter, setPlanFilter] = useState("all");
  const [sortDir, setSortDir] = useState<"newest" | "oldest">("newest");
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [checkingOutId, setCheckingOutId] = useState<string | null>(null);
  const [maxOccupancy, setMaxOccupancy] = useState<number | null>(null);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [todayAttendance, setTodayAttendance] = useState<AttendanceLog[]>([]);
  const [currentlyCheckedIn, setCurrentlyCheckedIn] = useState<number | null>(null);
  const [attendanceError, setAttendanceError] = useState<string | null>(null);
  const [isLoadingAttendance, setIsLoadingAttendance] = useState(true);

  useEffect(() => {
    const id = window.setInterval(() => {
      setNowMs((prev) => prev + 60000);
    }, 60000);
    return () => window.clearInterval(id);
  }, []);

  const refreshAttendance = useCallback(async () => {
    try {
      const result = await attendanceService.getToday(branchId);
      setTodayAttendance(result.records.map((record) => mapAttendance(record, organizationId)));
      setCurrentlyCheckedIn(result.currentlyCheckedIn);
      setAttendanceError(null);
    } catch (error) {
      setAttendanceError(error instanceof Error ? error.message : "Could not load live attendance");
    } finally {
      setIsLoadingAttendance(false);
    }
  }, [branchId, organizationId]);

  useEffect(() => {
    const initialLoadId = window.setTimeout(() => void refreshAttendance(), 0);
    const intervalId = window.setInterval(() => void refreshAttendance(), 30000);
    return () => {
      window.clearTimeout(initialLoadId);
      window.clearInterval(intervalId);
    };
  }, [refreshAttendance]);

  useEffect(() => {
    let active = true;
    void attendanceService
      .getSettings()
      .then((settings) => {
        if (active) {
          setMaxOccupancy(settings.maxOccupancyPerBranch * (branchId ? 1 : Math.max(1, branchCount)));
        }
      })
      .catch((error) => {
        if (active) {
          setSettingsError(error instanceof Error ? error.message : "Could not load occupancy settings");
        }
      });
    return () => {
      active = false;
    };
  }, [branchCount, branchId]);

  const memberMap = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);

  const insideList = useMemo(() => {
    const q = query.trim().toLowerCase();
    return todayAttendance
      .filter(
        (a) =>
          a.status === "Granted" &&
          !a.checkOutTime
      )
      .filter((a) => {
        const mem = memberMap.get(a.memberId);
        const pName = mem?.currentPlanName ?? a.planName ?? "";
        if (planFilter !== "all" && pName !== planFilter) return false;
        if (q && !a.memberName.toLowerCase().includes(q) && !a.memberCode.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .sort((a, b) =>
        sortDir === "newest"
          ? b.checkInTime.localeCompare(a.checkInTime)
          : a.checkInTime.localeCompare(b.checkInTime)
      );
  }, [memberMap, planFilter, query, sortDir, todayAttendance]);

  const occupancyCount = currentlyCheckedIn;
  const occupancyPct =
    maxOccupancy === null || occupancyCount === null
      ? null
      : Math.min(100, Math.round((occupancyCount / Math.max(1, maxOccupancy)) * 100));

  return (
    <div className="space-y-4">
      {/* Live Occupancy Banner */}
      <Card className="p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E8F3EF] text-[#075B55]">
              <Users className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <p className="text-sm font-bold text-[#202C2B]">
                  Live Gym Occupancy: <span className="text-[#075B55] tabular-nums">{occupancyCount ?? "—"}</span>
                  {maxOccupancy !== null && ` / ${maxOccupancy}`}
                </p>
                <span className="inline-flex items-center gap-1 rounded-full bg-[#E8F3EF] px-2 py-0.5 text-[10px] font-semibold text-[#27845C]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#27845C] animate-pulse" />
                  Live Timer
                </span>
              </div>
              <p className="text-xs text-[#84918D]">
                {attendanceError
                  ? `Live attendance could not be loaded: ${attendanceError}`
                  : occupancyPct === null
                  ? settingsError || "Loading live capacity settings…"
                  : `${occupancyPct}% floor capacity utilized · Duration from recorded check-ins`}
              </p>
            </div>
          </div>

          {occupancyPct !== null && (
            <div className="w-full sm:w-56">
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#EEF2EA]">
                <div className="h-full rounded-full bg-[#075B55]" style={{ width: `${occupancyPct}%` }} />
              </div>
            </div>
          )}
        </div>
      </Card>

      {/* Filters */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#A3ADA8]" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search currently checked-in member..."
            className="pl-9"
          />
        </div>
        <SelectField
          aria-label="Filter by plan"
          value={planFilter}
          onChange={(e) => setPlanFilter(e.target.value)}
          options={[
            { label: "All Plans", value: "all" },
            ...plans.map((p) => ({ label: p.name, value: p.name })),
          ]}
          className="w-48"
        />
        <SelectField
          aria-label="Sort by check-in time"
          value={sortDir}
          onChange={(e) => setSortDir(e.target.value as "newest" | "oldest")}
          options={[
            { label: "Newest Check-in", value: "newest" },
            { label: "Longest Inside", value: "oldest" },
          ]}
          className="w-40"
        />
      </div>

      {/* Live Member Cards */}
      {attendanceError ? (
        <Card className="p-12 text-center text-xs text-[#D96C6C]">
          Live attendance could not be loaded: {attendanceError}
        </Card>
      ) : insideList.length === 0 ? (
        <Card className="p-12 text-center text-xs text-[#84918D]">
          {isLoadingAttendance
            ? "Loading current attendance…"
            : "No members are currently checked in matching your filter."}
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {insideList.map((att) => {
            const mem = memberMap.get(att.memberId);
            const checkInTimeStr = new Date(att.checkInTime).toLocaleTimeString("en-IN", {
              hour: "2-digit",
              minute: "2-digit",
            });
            const duration = formatDurationMinutes(att.checkInTime, nowMs);

            return (
              <Card key={att.id} className="p-4 flex flex-col justify-between gap-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {mem?.avatarUrl ? (
                      <Image
                        src={mem.avatarUrl}
                        alt={att.memberName}
                        width={40}
                        height={40}
                        unoptimized
                        className="h-10 w-10 rounded-full object-cover border border-[#E4EAE5]"
                      />
                    ) : (
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#E8F3EF] text-xs font-bold text-[#075B55]">
                        {getInitials(att.memberName)}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[#202C2B]">{att.memberName}</p>
                      <p className="truncate text-xs text-[#84918D]">
                        {mem?.currentPlanName ?? att.planName} · {att.method}
                      </p>
                    </div>
                  </div>
                  {mem && <MembershipBadge status={mem.status} />}
                </div>

                <div className="flex items-center justify-between rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] px-3 py-2 text-xs">
                  <span className="text-[#84918D]">
                    In: <strong className="font-mono text-[#202C2B]">{checkInTimeStr}</strong>
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono font-semibold text-[#075B55]">
                    <Clock className="h-3.5 w-3.5" />
                    {duration} inside
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <Link href={`/members/${att.memberId}`} className="flex-1">
                    <Button size="sm" variant="outline" className="w-full">
                      <Eye className="h-3.5 w-3.5" />
                      Profile
                    </Button>
                  </Link>
                  <Button
                    size="sm"
                    className="flex-1"
                    disabled={checkingOutId === att.id}
                    onClick={async () => {
                      setCheckingOutId(att.id);
                      try {
                        await attendanceService.checkOut({ attendanceId: att.id });
                        toast.success(`Checked out ${att.memberName}`);
                        await Promise.all([hydrateFromBackend(), refreshAttendance()]);
                      } catch (error) {
                        toast.error(error instanceof Error ? error.message : "Could not check out member");
                      } finally {
                        setCheckingOutId(null);
                      }
                    }}
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Check Out
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
