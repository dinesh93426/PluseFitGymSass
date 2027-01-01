import { Prisma } from "@prisma/client";
import { prisma } from "../../config/database";
import { AuthenticatedContext } from "../../middleware/tenantContext";
import { AppError } from "../../utils/apiResponse";
import { getZonedDateParts, zonedEndOfDayUtc, zonedStartOfDayUtc } from "../memberships/membership.utils";
import { CrmDashboardQuery } from "./crm.validation";

export async function getLeadStats(caller: AuthenticatedContext, branchId?: string) {
  if (branchId && !caller.allBranchesAccess && !caller.branchIds.includes(branchId)) {
    throw new AppError("Forbidden: you do not have access to this branch", 403);
  }

  const baseWhere: Prisma.LeadWhereInput = {
    organizationId: caller.organizationId,
    deletedAt: null,
    isArchived: false,
    ...(branchId
      ? { branchId }
      : caller.allBranchesAccess
        ? {}
        : { branchId: { in: caller.branchIds } }),
  };

  const [totalLeads, byStatus, bySource, byPriority, byScoreCategory, unassignedLeads] =
    await Promise.all([
      prisma.lead.count({ where: baseWhere }),
      prisma.lead.groupBy({ by: ["stage"], where: baseWhere, _count: { _all: true } }),
      prisma.lead.groupBy({ by: ["source"], where: baseWhere, _count: { _all: true } }),
      prisma.lead.groupBy({ by: ["priority"], where: baseWhere, _count: { _all: true } }),
      prisma.lead.groupBy({ by: ["scoreCategory"], where: baseWhere, _count: { _all: true } }),
      prisma.lead.count({
        where: {
          ...baseWhere,
          assignedStaffUserId: null,
          stage: { notIn: ["CONVERTED", "LOST"] },
        },
      }),
    ]);

  return {
    totalLeads,
    unassignedLeads,
    byStatus: byStatus.map((s) => ({ status: s.stage, count: s._count._all })),
    bySource: bySource.map((s) => ({ source: s.source, count: s._count._all })),
    byPriority: byPriority.map((p) => ({ priority: p.priority, count: p._count._all })),
    byScoreCategory: byScoreCategory.map((c) => ({ category: c.scoreCategory, count: c._count._all })),
  };
}

export async function getCrmDashboard(
  caller: AuthenticatedContext,
  query: CrmDashboardQuery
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
  const parts = getZonedDateParts(now, tz);
  const todayStart = zonedStartOfDayUtc(parts.year, parts.month, parts.day, tz);
  const todayEnd = zonedEndOfDayUtc(parts.year, parts.month, parts.day, tz);
  const monthStart = zonedStartOfDayUtc(parts.year, parts.month, 1, tz);

  const prevMonthAnchor = new Date(Date.UTC(parts.year, parts.month - 2, 1));
  const prevMonthStart = zonedStartOfDayUtc(
    prevMonthAnchor.getUTCFullYear(),
    prevMonthAnchor.getUTCMonth() + 1,
    1,
    tz
  );

  const sixMonthsAnchor = new Date(Date.UTC(parts.year, parts.month - 6, 1));
  const sixMonthStart = zonedStartOfDayUtc(
    sixMonthsAnchor.getUTCFullYear(),
    sixMonthsAnchor.getUTCMonth() + 1,
    1,
    tz
  );

  const monthBuckets = Array.from({ length: 6 }, (_, idx) => {
    const d = new Date(Date.UTC(parts.year, parts.month - 6 + idx, 1));
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth() + 1;
    return {
      monthKey: `${y}-${String(m).padStart(2, "0")}`,
      label: new Intl.DateTimeFormat("en", { month: "short", timeZone: "UTC" }).format(d),
      leads: 0,
      converted: 0,
    };
  });

  const dateFilter =
    query.dateFrom || query.dateTo
      ? {
          ...(query.dateFrom ? { gte: new Date(query.dateFrom) } : {}),
          ...(query.dateTo ? { lte: new Date(query.dateTo) } : {}),
        }
      : undefined;

  const branchWhere = query.branchId
    ? { branchId: query.branchId }
    : caller.allBranchesAccess
      ? {}
      : { branchId: { in: caller.branchIds } };

  const baseLeadWhere: Prisma.LeadWhereInput = {
    organizationId: caller.organizationId,
    deletedAt: null,
    isArchived: false,
    ...branchWhere,
    ...(dateFilter ? { createdAt: dateFilter } : {}),
  };

  const [
    totalLeads,
    newLeadsToday,
    leadsThisMonth,
    byStatus,
    bySource,
    convertedLeads,
    lostLeads,
    unassignedLeads,
    pendingFollowUps,
    overdueFollowUps,
    staffLeads,
    branchGroups,
    branches,
    previousMonthLeadsCount,
    trendLeads,
    trialBookingsCount,
    upcomingTrials,
    dueFollowUpsToday,
    recentLeads,
  ] = await Promise.all([
    prisma.lead.count({ where: baseLeadWhere }),
    prisma.lead.count({
      where: {
        organizationId: caller.organizationId,
        deletedAt: null,
        isArchived: false,
        ...branchWhere,
        createdAt: { gte: todayStart },
      },
    }),
    prisma.lead.count({
      where: {
        organizationId: caller.organizationId,
        deletedAt: null,
        isArchived: false,
        ...branchWhere,
        createdAt: { gte: monthStart },
      },
    }),
    prisma.lead.groupBy({ by: ["stage"], where: baseLeadWhere, _count: { _all: true } }),
    prisma.lead.groupBy({ by: ["source"], where: baseLeadWhere, _count: { _all: true } }),
    prisma.lead.count({ where: { ...baseLeadWhere, stage: "CONVERTED" } }),
    prisma.lead.count({ where: { ...baseLeadWhere, stage: "LOST" } }),
    prisma.lead.count({
      where: {
        ...baseLeadWhere,
        assignedStaffUserId: null,
        stage: { notIn: ["CONVERTED", "LOST"] },
      },
    }),
    prisma.followUp.count({
      where: {
        organizationId: caller.organizationId,
        status: "PENDING",
        lead: { deletedAt: null, isArchived: false, ...branchWhere },
      },
    }),
    prisma.followUp.count({
      where: {
        organizationId: caller.organizationId,
        OR: [
          { status: "OVERDUE" },
          { status: "PENDING", scheduledAt: { lt: now } },
        ],
        lead: { deletedAt: null, isArchived: false, ...branchWhere },
      },
    }),
    prisma.lead.findMany({
      where: { ...baseLeadWhere, assignedStaffUserId: { not: null } },
      select: {
        assignedStaffUserId: true,
        assignedStaffName: true,
        stage: true,
      },
    }),
    prisma.lead.groupBy({
      by: ["branchId", "stage"],
      where: baseLeadWhere,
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
    prisma.lead.count({
      where: {
        organizationId: caller.organizationId,
        deletedAt: null,
        isArchived: false,
        ...branchWhere,
        createdAt: { gte: prevMonthStart, lt: monthStart },
      },
    }),
    prisma.lead.findMany({
      where: {
        organizationId: caller.organizationId,
        deletedAt: null,
        isArchived: false,
        ...branchWhere,
        createdAt: { gte: sixMonthStart },
      },
      select: { createdAt: true, stage: true },
    }),
    prisma.leadTrial.count({
      where: {
        organizationId: caller.organizationId,
        ...branchWhere,
        status: { not: "CANCELLED" },
        ...(dateFilter ? { trialDate: dateFilter } : {}),
      },
    }),
    prisma.leadTrial.findMany({
      where: {
        organizationId: caller.organizationId,
        ...branchWhere,
        status: { in: ["SCHEDULED", "CONFIRMED"] },
      },
      orderBy: { startTime: "asc" },
      take: 6,
      include: {
        lead: { select: { id: true, fullName: true, phone: true } },
        trainer: { select: { id: true, fullName: true } },
      },
    }),
    prisma.followUp.findMany({
      where: {
        organizationId: caller.organizationId,
        status: { in: ["PENDING", "OVERDUE"] },
        scheduledAt: { gte: todayStart, lte: todayEnd },
        lead: { deletedAt: null, isArchived: false, ...branchWhere },
      },
      orderBy: { scheduledAt: "asc" },
      take: 6,
      include: {
        lead: { select: { id: true, fullName: true, phone: true } },
      },
    }),
    prisma.lead.findMany({
      where: baseLeadWhere,
      orderBy: { createdAt: "desc" },
      take: 6,
      select: {
        id: true,
        fullName: true,
        source: true,
        interestPlan: true,
        stage: true,
        estimatedValueInr: true,
        createdAt: true,
      },
    }),
  ]);

  // Documented conversion rate formula: (convertedLeads / totalLeads) * 100
  const conversionRatePct =
    totalLeads > 0 ? Math.round((convertedLeads / totalLeads) * 10000) / 100 : 0;

  const staffPerfMap = new Map<
    string,
    { userId: string; fullName: string; totalAssigned: number; converted: number; lost: number }
  >();
  for (const row of staffLeads) {
    const uid = row.assignedStaffUserId!;
    const curr = staffPerfMap.get(uid) ?? {
      userId: uid,
      fullName: row.assignedStaffName ?? "Staff",
      totalAssigned: 0,
      converted: 0,
      lost: 0,
    };
    curr.totalAssigned += 1;
    if (row.stage === "CONVERTED") curr.converted += 1;
    if (row.stage === "LOST") curr.lost += 1;
    staffPerfMap.set(uid, curr);
  }

  const branchMap = new Map(branches.map((b) => [b.id, b]));
  const branchPerfMap = new Map<
    string,
    { branchId: string; branchCode: string; branchName: string; totalLeads: number; converted: number }
  >();
  for (const row of branchGroups) {
    const curr = branchPerfMap.get(row.branchId) ?? {
      branchId: row.branchId,
      branchCode: branchMap.get(row.branchId)?.code ?? "",
      branchName: branchMap.get(row.branchId)?.name ?? "Unknown",
      totalLeads: 0,
      converted: 0,
    };
    curr.totalLeads += row._count._all;
    if (row.stage === "CONVERTED") curr.converted += row._count._all;
    branchPerfMap.set(row.branchId, curr);
  }

  const bucketMap = new Map(monthBuckets.map((b) => [b.monthKey, b]));
  for (const row of trendLeads) {
    const p = getZonedDateParts(row.createdAt, tz);
    const key = `${p.year}-${String(p.month).padStart(2, "0")}`;
    const bucket = bucketMap.get(key);
    if (!bucket) continue;
    bucket.leads += 1;
    if (row.stage === "CONVERTED") bucket.converted += 1;
  }

  const newLeadsMomPct =
    previousMonthLeadsCount > 0
      ? Math.round(((leadsThisMonth - previousMonthLeadsCount) / previousMonthLeadsCount) * 100)
      : null;

  return {
    timezone: tz,
    totalLeads,
    newLeadsToday,
    leadsThisMonth,
    previousMonthLeadsCount,
    newLeadsMomPct,
    convertedLeads,
    lostLeads,
    trialBookingsCount,
    conversionRatePct,
    conversionFormula: "convertedLeads / totalLeads * 100",
    pendingFollowUps,
    overdueFollowUps,
    unassignedLeads,
    leadsByStatus: byStatus.map((s) => ({ status: s.stage, count: s._count._all })),
    leadsBySource: bySource.map((s) => ({ source: s.source, count: s._count._all })),
    monthlyTrend: monthBuckets,
    upcomingTrials: upcomingTrials.map((t) => ({
      id: t.id,
      leadId: t.leadId,
      leadName: t.lead.fullName,
      phone: t.lead.phone,
      trialDate: t.trialDate.toISOString().slice(0, 10),
      trialTime: new Intl.DateTimeFormat("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: tz,
      }).format(t.startTime),
      trainerName: t.trainer?.fullName ?? "Assigned Coach",
      status: t.status,
    })),
    dueFollowUpsToday: dueFollowUpsToday.map((f) => ({
      id: f.id,
      leadId: f.leadId,
      leadName: f.lead.fullName,
      phone: f.lead.phone,
      type: f.type,
      assignedTo: f.assignedTo,
      status: f.status,
      scheduledAt: f.scheduledAt.toISOString(),
    })),
    recentLeads: recentLeads.map((l) => ({
      id: l.id,
      fullName: l.fullName,
      source: l.source,
      interestPlan: l.interestPlan ?? "General",
      stage: l.stage,
      estimatedValueInr: Number(l.estimatedValueInr ?? 0),
      createdAt: l.createdAt.toISOString(),
    })),
    staffPerformance: Array.from(staffPerfMap.values()).map((s) => ({
      ...s,
      conversionRatePct:
        s.totalAssigned > 0 ? Math.round((s.converted / s.totalAssigned) * 10000) / 100 : 0,
    })),
    branchPerformance: Array.from(branchPerfMap.values()).map((b) => ({
      ...b,
      conversionRatePct:
        b.totalLeads > 0 ? Math.round((b.converted / b.totalLeads) * 10000) / 100 : 0,
    })),
  };
}
