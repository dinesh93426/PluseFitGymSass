import { Prisma } from "@prisma/client";
import { prisma } from "../../config/database";
import { AuthenticatedContext } from "../../middleware/tenantContext";
import { AppError } from "../../utils/apiResponse";
import { resolveTrainerScopeId } from "../members/members.utils";
import {
  addCalendarDaysInZone,
  getDaysUntilInZone,
  getZonedDateParts,
  zonedEndOfDayUtc,
  zonedStartOfDayUtc,
} from "../memberships/membership.utils";
import { getOrDefaultAttendanceSettings, serializeAttendance } from "./attendance.service";
import { AttendanceDashboardQuery, ListAttendanceQuery } from "./attendance.validation";

function getZonedHour(date: Date, timeZone: string): number {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hour: "2-digit",
      hour12: false,
    }).formatToParts(date);
    const h = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
    return h === 24 ? 0 : h;
  } catch {
    return date.getUTCHours();
  }
}

export async function getMemberAttendanceHistory(
  caller: AuthenticatedContext,
  memberId: string,
  query: ListAttendanceQuery
) {
  const trainerScopeId = await resolveTrainerScopeId(caller);
  const member = await prisma.member.findFirst({
    where: { id: memberId, organizationId: caller.organizationId, deletedAt: null },
    select: {
      id: true,
      memberCode: true,
      fullName: true,
      branchId: true,
      joinDate: true,
      lastVisitAt: true,
      assignedTrainerId: true,
    },
  });
  if (!member) throw new AppError("Member not found in your organization", 404);
  if (!caller.allBranchesAccess && !caller.branchIds.includes(member.branchId)) {
    throw new AppError("Forbidden: member belongs to an unassigned branch", 403);
  }
  if (trainerScopeId && member.assignedTrainerId !== trainerScopeId) {
    throw new AppError("Forbidden: trainer cannot access unassigned member attendance", 403);
  }

  const org = await prisma.organization.findFirst({
    where: { id: caller.organizationId },
    select: { timezone: true },
  });
  const tz = org?.timezone ?? "Asia/Kolkata";
  const now = new Date();
  const todayParts = getZonedDateParts(now, tz);
  const monthStart = zonedStartOfDayUtc(todayParts.year, todayParts.month, 1, tz);

  const validVisitStatuses = ["CHECKED_IN" as const, "CHECKED_OUT" as const, "GRANTED" as const];
  const where: Prisma.AttendanceWhereInput = {
    organizationId: caller.organizationId,
    memberId: member.id,
    ...(query.branchId ? { branchId: query.branchId } : {}),
    ...(query.method ? { method: query.method } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.dateFrom || query.dateTo
      ? {
          checkInTime: {
            ...(query.dateFrom ? { gte: new Date(query.dateFrom) } : {}),
            ...(query.dateTo ? { lte: new Date(query.dateTo) } : {}),
          },
        }
      : {}),
  };

  const skip = (query.page - 1) * query.limit;

  const [allValidVisits, monthVisits, durationAgg, paginatedTotal, paginatedItems] =
    await Promise.all([
      prisma.attendance.findMany({
        where: {
          organizationId: caller.organizationId,
          memberId: member.id,
          status: { in: validVisitStatuses },
        },
        select: { checkInTime: true, durationMinutes: true },
        orderBy: { checkInTime: "desc" },
      }),
      prisma.attendance.count({
        where: {
          organizationId: caller.organizationId,
          memberId: member.id,
          status: { in: validVisitStatuses },
          checkInTime: { gte: monthStart },
        },
      }),
      prisma.attendance.aggregate({
        where: {
          organizationId: caller.organizationId,
          memberId: member.id,
          status: { in: validVisitStatuses },
          durationMinutes: { not: null },
        },
        _sum: { durationMinutes: true },
        _avg: { durationMinutes: true },
      }),
      prisma.attendance.count({ where }),
      prisma.attendance.findMany({
        where,
        include: {
          branch: { select: { id: true, code: true, name: true } },
          recordedBy: { select: { id: true, fullName: true } },
        },
        orderBy: { [query.sortBy]: query.sortOrder },
        skip,
        take: query.limit,
      }),
    ]);

  // Calculate unique attendance day keys, current streak, and weekly frequency
  const dayKeysDesc: string[] = [];
  const daySet = new Set<string>();
  for (const v of allValidVisits) {
    const p = getZonedDateParts(v.checkInTime, tz);
    const key = `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
    if (!daySet.has(key)) {
      daySet.add(key);
      dayKeysDesc.push(key);
    }
  }

  let streakDays = 0;
  if (dayKeysDesc.length > 0) {
    const todayStart = zonedStartOfDayUtc(todayParts.year, todayParts.month, todayParts.day, tz);
    const yesterdayStart = addCalendarDaysInZone(todayStart, -1, tz);
    const yParts = getZonedDateParts(yesterdayStart, tz);
    const todayKey = `${todayParts.year}-${String(todayParts.month).padStart(2, "0")}-${String(todayParts.day).padStart(2, "0")}`;
    const yesterdayKey = `${yParts.year}-${String(yParts.month).padStart(2, "0")}-${String(yParts.day).padStart(2, "0")}`;

    let cursorDate = daySet.has(todayKey)
      ? todayStart
      : daySet.has(yesterdayKey)
        ? yesterdayStart
        : null;

    while (cursorDate) {
      const cp = getZonedDateParts(cursorDate, tz);
      const cKey = `${cp.year}-${String(cp.month).padStart(2, "0")}-${String(cp.day).padStart(2, "0")}`;
      if (!daySet.has(cKey)) break;
      streakDays += 1;
      cursorDate = addCalendarDaysInZone(cursorDate, -1, tz);
    }
  }

  const weeksSinceJoin = Math.max(
    1,
    (now.getTime() - member.joinDate.getTime()) / (7 * 24 * 60 * 60 * 1000)
  );
  const averageVisitsPerWeek = Math.round((allValidVisits.length / weeksSinceJoin) * 100) / 100;

  // Missed attendance pattern over last 30 days
  const daysSinceLastVisit = member.lastVisitAt
    ? Math.max(0, getDaysUntilInZone(now, member.lastVisitAt, tz))
    : null;
  const recent30Cutoff = addCalendarDaysInZone(now, -30, tz);
  const last30UniqueDays = allValidVisits.filter((v) => v.checkInTime >= recent30Cutoff).length;

  return {
    member,
    metrics: {
      totalVisits: allValidVisits.length,
      currentMonthVisits: monthVisits,
      lastVisitAt: member.lastVisitAt,
      daysSinceLastVisit,
      averageVisitsPerWeek,
      attendanceStreakDays: streakDays,
      totalGymMinutes: durationAgg._sum.durationMinutes ?? 0,
      averageWorkoutMinutes: Math.round(durationAgg._avg.durationMinutes ?? 0),
      missedAttendancePattern: {
        visitsLast30Days: last30UniqueDays,
        daysMissedInLast30: Math.max(0, 30 - Math.min(30, last30UniqueDays)),
        statusLabel:
          daysSinceLastVisit === null
            ? "NO_VISITS_YET"
            : daysSinceLastVisit >= 14
              ? "AT_RISK_INACTIVE"
              : daysSinceLastVisit >= 7
                ? "SLIPPING"
                : "CONSISTENT",
      },
    },
    history: {
      items: paginatedItems.map(serializeAttendance),
      pagination: {
        page: query.page,
        limit: query.limit,
        total: paginatedTotal,
        totalPages: Math.max(1, Math.ceil(paginatedTotal / query.limit)),
      },
    },
  };
}

export async function detectLowAttendanceMembers(
  caller: AuthenticatedContext,
  branchId?: string
) {
  if (branchId && !caller.allBranchesAccess && !caller.branchIds.includes(branchId)) {
    throw new AppError("Forbidden: you do not have access to this branch", 403);
  }

  const [org, settings] = await Promise.all([
    prisma.organization.findFirst({
      where: { id: caller.organizationId },
      select: { timezone: true },
    }),
    getOrDefaultAttendanceSettings(caller.organizationId),
  ]);
  const tz = org?.timezone ?? "Asia/Kolkata";
  const now = new Date();
  const inactiveThreshold = settings.lowAttendanceInactiveDays;
  const dropThreshold = settings.declineDropPctThreshold;
  const cutoff28 = addCalendarDaysInZone(now, -28, tz);
  const cutoff14 = addCalendarDaysInZone(now, -14, tz);

  const activeMembers = await prisma.member.findMany({
    where: {
      organizationId: caller.organizationId,
      deletedAt: null,
      status: { in: ["ACTIVE", "EXPIRING_SOON"] },
      ...(branchId
        ? { branchId }
        : caller.allBranchesAccess
          ? {}
          : { branchId: { in: caller.branchIds } }),
      memberships: { some: { status: "ACTIVE" } },
    },
    select: {
      id: true,
      memberCode: true,
      fullName: true,
      phone: true,
      branchId: true,
      joinDate: true,
      lastVisitAt: true,
      attendanceRecords: {
        where: {
          status: { in: ["CHECKED_IN", "CHECKED_OUT", "GRANTED"] },
          checkInTime: { gte: cutoff28 },
        },
        select: { checkInTime: true },
      },
    },
  });

  const flagged: Array<{
    memberId: string;
    memberCode: string;
    fullName: string;
    branchId: string;
    lastVisitAt: Date | null;
    daysSinceLastVisit: number | null;
    recent14DayVisits: number;
    prior14DayVisits: number;
    riskCategory: "LOW" | "MEDIUM" | "HIGH";
    reasons: string[];
  }> = [];

  for (const m of activeMembers) {
    const recent14 = m.attendanceRecords.filter((r) => r.checkInTime >= cutoff14).length;
    const prior14 = m.attendanceRecords.filter((r) => r.checkInTime < cutoff14).length;
    const daysSinceLastVisit = m.lastVisitAt
      ? Math.max(0, getDaysUntilInZone(now, m.lastVisitAt, tz))
      : Math.max(0, getDaysUntilInZone(now, m.joinDate, tz));

    const reasons: string[] = [];
    let riskScore = 0;

    if (!m.lastVisitAt && daysSinceLastVisit >= inactiveThreshold) {
      reasons.push(`Active membership with zero visits in ${daysSinceLastVisit} days since joining`);
      riskScore += 65;
    } else if (m.lastVisitAt && daysSinceLastVisit >= inactiveThreshold) {
      reasons.push(`No gym visit in ${daysSinceLastVisit} days (threshold: ${inactiveThreshold}d)`);
      riskScore += daysSinceLastVisit >= inactiveThreshold * 2 ? 75 : 50;
    }

    if (prior14 >= 3) {
      const dropPct = Math.round(((prior14 - recent14) / prior14) * 100);
      if (dropPct >= dropThreshold) {
        reasons.push(
          `Attendance dropped ${dropPct}% (${prior14} visits prior 14d -> ${recent14} visits last 14d)`
        );
        riskScore += dropPct >= 70 ? 50 : 35;
      }
    }

    if (reasons.length > 0) {
      const riskCategory: "LOW" | "MEDIUM" | "HIGH" =
        riskScore >= 65 ? "HIGH" : riskScore >= 35 ? "MEDIUM" : "LOW";
      flagged.push({
        memberId: m.id,
        memberCode: m.memberCode,
        fullName: m.fullName,
        branchId: m.branchId,
        lastVisitAt: m.lastVisitAt,
        daysSinceLastVisit: m.lastVisitAt ? daysSinceLastVisit : null,
        recent14DayVisits: recent14,
        prior14DayVisits: prior14,
        riskCategory,
        reasons,
      });
    }
  }

  return flagged.sort((a, b) => {
    const order = { HIGH: 0, MEDIUM: 1, LOW: 2 };
    return order[a.riskCategory] - order[b.riskCategory];
  });
}

export async function getAttendanceStats(caller: AuthenticatedContext, branchId?: string) {
  if (branchId && !caller.allBranchesAccess && !caller.branchIds.includes(branchId)) {
    throw new AppError("Forbidden: you do not have access to this branch", 403);
  }

  const org = await prisma.organization.findFirst({
    where: { id: caller.organizationId },
    select: { timezone: true },
  });
  const tz = org?.timezone ?? "Asia/Kolkata";
  const now = new Date();
  const todayParts = getZonedDateParts(now, tz);
  const todayStart = zonedStartOfDayUtc(todayParts.year, todayParts.month, todayParts.day, tz);
  const todayEnd = zonedEndOfDayUtc(todayParts.year, todayParts.month, todayParts.day, tz);
  const monthStart = zonedStartOfDayUtc(todayParts.year, todayParts.month, 1, tz);

  const validStatuses = ["CHECKED_IN" as const, "CHECKED_OUT" as const, "GRANTED" as const];
  const scopeWhere: Prisma.AttendanceWhereInput = {
    organizationId: caller.organizationId,
    ...(branchId
      ? { branchId }
      : caller.allBranchesAccess
        ? {}
        : { branchId: { in: caller.branchIds } }),
    status: { in: validStatuses },
  };

  const [todayCheckIns, currentlyInside, monthCheckIns, durationAgg, methodGroups] =
    await Promise.all([
      prisma.attendance.count({
        where: { ...scopeWhere, checkInTime: { gte: todayStart, lte: todayEnd } },
      }),
      prisma.attendance.count({
        where: {
          organizationId: caller.organizationId,
          ...(branchId
            ? { branchId }
            : caller.allBranchesAccess
              ? {}
              : { branchId: { in: caller.branchIds } }),
          status: "CHECKED_IN",
        },
      }),
      prisma.attendance.count({
        where: { ...scopeWhere, checkInTime: { gte: monthStart } },
      }),
      prisma.attendance.aggregate({
        where: { ...scopeWhere, durationMinutes: { not: null } },
        _avg: { durationMinutes: true },
      }),
      prisma.attendance.groupBy({
        by: ["method"],
        where: { ...scopeWhere, checkInTime: { gte: monthStart } },
        _count: { _all: true },
      }),
    ]);

  return {
    timezone: tz,
    todayCheckIns,
    currentlyCheckedIn: currentlyInside,
    monthCheckIns,
    averageWorkoutMinutes: Math.round(durationAgg._avg.durationMinutes ?? 0),
    byMethod: methodGroups.map((m) => ({
      method: m.method,
      count: m._count._all,
    })),
  };
}

export async function getAttendanceDashboard(
  caller: AuthenticatedContext,
  query: AttendanceDashboardQuery
) {
  if (query.branchId && !caller.allBranchesAccess && !caller.branchIds.includes(query.branchId)) {
    throw new AppError("Forbidden: you do not have access to this branch", 403);
  }

  const org = await prisma.organization.findFirst({
    where: { id: caller.organizationId },
    select: { timezone: true },
  });
  const tz = org?.timezone ?? "Asia/Kolkata";
  const now = new Date();
  const todayParts = getZonedDateParts(now, tz);
  const todayStart = zonedStartOfDayUtc(todayParts.year, todayParts.month, todayParts.day, tz);
  const todayEnd = zonedEndOfDayUtc(todayParts.year, todayParts.month, todayParts.day, tz);
  const defaultLookback = addCalendarDaysInZone(todayStart, -90, tz);

  const rangeFrom = query.dateFrom ? new Date(query.dateFrom) : defaultLookback;
  const rangeTo = query.dateTo ? new Date(query.dateTo) : todayEnd;

  const validStatuses = ["CHECKED_IN" as const, "CHECKED_OUT" as const, "GRANTED" as const];
  const branchFilter: Prisma.AttendanceWhereInput = query.branchId
    ? { branchId: query.branchId }
    : caller.allBranchesAccess
      ? {}
      : { branchId: { in: caller.branchIds } };

  const [
    todayTotalCheckIns,
    currentlyCheckedInMembers,
    todayMemberGroups,
    todayMethodGroups,
    lastAttendanceActivity,
    logsInRange,
    branchGroups,
    branches,
    topMemberGroups,
    decliningMembers,
  ] = await Promise.all([
    prisma.attendance.count({
      where: {
        organizationId: caller.organizationId,
        ...branchFilter,
        status: { in: validStatuses },
        checkInTime: { gte: todayStart, lte: todayEnd },
      },
    }),
    prisma.attendance.count({
      where: {
        organizationId: caller.organizationId,
        ...branchFilter,
        status: "CHECKED_IN",
      },
    }),
    prisma.attendance.groupBy({
      by: ["memberId"],
      where: {
        organizationId: caller.organizationId,
        ...branchFilter,
        status: { in: validStatuses },
        checkInTime: { gte: todayStart, lte: todayEnd },
      },
    }),
    prisma.attendance.groupBy({
      by: ["method"],
      where: {
        organizationId: caller.organizationId,
        ...branchFilter,
        status: { in: validStatuses },
        checkInTime: { gte: todayStart, lte: todayEnd },
      },
      _count: { _all: true },
    }),
    prisma.attendance.findMany({
      where: {
        organizationId: caller.organizationId,
        ...branchFilter,
        status: { in: validStatuses },
      },
      orderBy: { checkInTime: "desc" },
      take: 8,
      include: {
        member: { select: { id: true, memberCode: true, fullName: true, avatarUrl: true } },
        branch: { select: { id: true, code: true, name: true } },
      },
    }),
    prisma.attendance.findMany({
      where: {
        organizationId: caller.organizationId,
        ...branchFilter,
        status: { in: validStatuses },
        checkInTime: { gte: rangeFrom, lte: rangeTo },
      },
      select: { checkInTime: true },
    }),
    prisma.attendance.groupBy({
      by: ["branchId"],
      where: {
        organizationId: caller.organizationId,
        ...branchFilter,
        status: { in: validStatuses },
        checkInTime: { gte: rangeFrom, lte: rangeTo },
      },
      _count: { _all: true },
    }),
    prisma.branch.findMany({
      where: {
        organizationId: caller.organizationId,
        deletedAt: null,
        ...(caller.allBranchesAccess ? {} : { id: { in: caller.branchIds } }),
      },
      select: { id: true, code: true, name: true },
    }),
    prisma.attendance.groupBy({
      by: ["memberId"],
      where: {
        organizationId: caller.organizationId,
        ...branchFilter,
        status: { in: validStatuses },
        checkInTime: { gte: rangeFrom, lte: rangeTo },
      },
      _count: { _all: true },
      orderBy: { _count: { memberId: "desc" } },
      take: 10,
    }),
    detectLowAttendanceMembers(caller, query.branchId),
  ]);

  const hourlyMap = new Map<number, number>();
  const dailyMap = new Map<string, number>();
  const weeklyMap = new Map<string, number>();
  const monthlyMap = new Map<string, number>();

  for (const log of logsInRange) {
    const p = getZonedDateParts(log.checkInTime, tz);
    const hour = getZonedHour(log.checkInTime, tz);
    hourlyMap.set(hour, (hourlyMap.get(hour) ?? 0) + 1);

    const dKey = `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
    dailyMap.set(dKey, (dailyMap.get(dKey) ?? 0) + 1);

    const utcDay = new Date(Date.UTC(p.year, p.month - 1, p.day));
    const dayNum = utcDay.getUTCDay() || 7;
    utcDay.setUTCDate(utcDay.getUTCDate() - dayNum + 1);
    const wKey = `${utcDay.getUTCFullYear()}-${String(utcDay.getUTCMonth() + 1).padStart(2, "0")}-${String(utcDay.getUTCDate()).padStart(2, "0")}`;
    weeklyMap.set(wKey, (weeklyMap.get(wKey) ?? 0) + 1);

    const mKey = `${p.year}-${String(p.month).padStart(2, "0")}`;
    monthlyMap.set(mKey, (monthlyMap.get(mKey) ?? 0) + 1);
  }

  const branchMap = new Map(branches.map((b) => [b.id, b]));
  const topIds = topMemberGroups.map((g) => g.memberId);
  const topMembers =
    topIds.length > 0
      ? await prisma.member.findMany({
          where: { id: { in: topIds }, organizationId: caller.organizationId },
          select: { id: true, memberCode: true, fullName: true, branchId: true },
        })
      : [];
  const memberMap = new Map(topMembers.map((m) => [m.id, m]));

  const peakAttendanceHours = Array.from(hourlyMap.entries())
    .map(([hour, checkIns]) => ({ hour, label: `${String(hour).padStart(2, "0")}:00`, checkIns }))
    .sort((a, b) => b.checkIns - a.checkIns);

  const methodCountMap = new Map(todayMethodGroups.map((g) => [g.method, g._count._all]));

  return {
    timezone: tz,
    todayTotalCheckIns,
    currentlyCheckedInMembers,
    uniqueMembersVisitedToday: todayMemberGroups.length,
    fingerprintCheckInsToday: methodCountMap.get("FINGERPRINT") ?? 0,
    faceRecognitionCheckInsToday:
      (methodCountMap.get("FACE_RECOGNITION") ?? 0) +
      (methodCountMap.get("BIOMETRIC_FACE_ID") ?? 0) +
      (methodCountMap.get("BIOMETRIC") ?? 0),
    qrCheckInsToday:
      (methodCountMap.get("QR_CODE") ?? 0) + (methodCountMap.get("QR_SCAN") ?? 0),
    manualCheckInsToday:
      (methodCountMap.get("MANUAL") ?? 0) + (methodCountMap.get("MANUAL_DESK") ?? 0),
    lastAttendanceActivity: lastAttendanceActivity.map((item) => ({
      id: item.id,
      memberId: item.memberId,
      memberCode: item.member?.memberCode ?? "",
      memberName: item.member?.fullName ?? "Member",
      memberPhoto: item.member?.avatarUrl ?? null,
      branchId: item.branchId,
      branchName: item.branch?.name ?? "Branch",
      method: item.method,
      status: item.status,
      checkInTime: item.checkInTime,
      checkOutTime: item.checkOutTime,
    })),
    peakAttendanceHours,
    dailyAttendanceTrends: Array.from(dailyMap.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([date, checkIns]) => ({ date, checkIns })),
    weeklyAttendanceTrends: Array.from(weeklyMap.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([weekStart, checkIns]) => ({ weekStart, checkIns })),
    monthlyAttendanceTrends: Array.from(monthlyMap.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([month, checkIns]) => ({ month, checkIns })),
    branchWiseAttendance: branchGroups.map((g) => ({
      branchId: g.branchId,
      branchCode: branchMap.get(g.branchId)?.code ?? "",
      branchName: branchMap.get(g.branchId)?.name ?? "Unknown",
      checkIns: g._count._all,
    })),
    mostActiveMembers: topMemberGroups.map((g) => ({
      memberId: g.memberId,
      memberCode: memberMap.get(g.memberId)?.memberCode ?? "",
      fullName: memberMap.get(g.memberId)?.fullName ?? "Unknown",
      visits: g._count._all,
    })),
    membersWithDecliningAttendance: decliningMembers,
  };
}
