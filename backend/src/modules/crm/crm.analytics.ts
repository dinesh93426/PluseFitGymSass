import { Prisma } from "@prisma/client";
import { prisma } from "../../config/database";
import { AuthenticatedContext } from "../../middleware/tenantContext";
import { AppError } from "../../utils/apiResponse";
import { getZonedDateParts, zonedStartOfDayUtc } from "../memberships/membership.utils";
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
  const monthStart = zonedStartOfDayUtc(parts.year, parts.month, 1, tz);

  const dateFilter =
    query.dateFrom || query.dateTo
      ? {
          ...(query.dateFrom ? { gte: new Date(query.dateFrom) } : {}),
          ...(query.dateTo ? { lte: new Date(query.dateTo) } : {}),
        }
      : undefined;

  const branchWhere: Prisma.LeadWhereInput = query.branchId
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

  return {
    timezone: tz,
    totalLeads,
    newLeadsToday,
    leadsThisMonth,
    convertedLeads,
    lostLeads,
    conversionRatePct,
    conversionFormula: "convertedLeads / totalLeads * 100",
    pendingFollowUps,
    overdueFollowUps,
    unassignedLeads,
    leadsByStatus: byStatus.map((s) => ({ status: s.stage, count: s._count._all })),
    leadsBySource: bySource.map((s) => ({ source: s.source, count: s._count._all })),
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
