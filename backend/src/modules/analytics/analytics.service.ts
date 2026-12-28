import { AssignmentStatus, MembershipStatus, Prisma } from "@prisma/client";
import { prisma } from "../../config/database";
import { AuthenticatedContext } from "../../middleware/tenantContext";
import { AppError } from "../../utils/apiResponse";
import { getAttendanceDashboard } from "../attendance/attendance.analytics";
import { getAutomationDashboard } from "../automations/automations.service";
import {
  getBillingDashboard,
  getDuesReport,
  getPaymentMethodReport,
} from "../billing/billing.service";
import { getCrmDashboard } from "../crm/crm.analytics";
import { getZonedDateParts, zonedStartOfDayUtc } from "../memberships/membership.utils";
import { appCache, invalidateOrgAnalyticsCache, orgCacheKey } from "../../utils/cache";

export { invalidateOrgAnalyticsCache };

function analyticsCacheSuffix(
  metric: string,
  caller: AuthenticatedContext,
  query: AnalyticsFilterQuery
) {
  const scopeKey = caller.allBranchesAccess
    ? "all"
    : [...caller.branchIds].sort().join(",");
  return `${metric}:${scopeKey}:${query.branchId ?? "all"}:${query.dateFrom ?? ""}:${query.dateTo ?? ""}:${query.page ?? 1}:${query.limit ?? 20}`;
}

export interface AnalyticsFilterQuery {
  branchId?: string;
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  limit?: number;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function buildBranchScope(caller: AuthenticatedContext, branchId?: string) {
  if (branchId && !caller.allBranchesAccess && !caller.branchIds.includes(branchId)) {
    throw new AppError("Forbidden: you do not have access to this branch", 403);
  }
  return branchId
    ? { branchId }
    : caller.allBranchesAccess
      ? {}
      : { branchId: { in: caller.branchIds } };
}

export async function getRevenueAnalytics(caller: AuthenticatedContext, query: AnalyticsFilterQuery) {
  const billing = await getBillingDashboard(caller, {
    branchId: query.branchId,
    dateFrom: query.dateFrom,
    dateTo: query.dateTo,
    page: 1,
    limit: 20,
  });

  const tz = billing.timezone ?? "Asia/Kolkata";
  const now = new Date();
  const parts = getZonedDateParts(now, tz);
  const thisMonthStart = zonedStartOfDayUtc(parts.year, parts.month, 1, tz);
  const prevMonthStart = zonedStartOfDayUtc(
    parts.month === 1 ? parts.year - 1 : parts.year,
    parts.month === 1 ? 12 : parts.month - 1,
    1,
    tz
  );
  const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  if (query.branchId && !caller.allBranchesAccess && !caller.branchIds.includes(query.branchId)) {
    throw new AppError("Forbidden: you do not have access to this branch", 403);
  }
  const branchSqlFilter = query.branchId
    ? Prisma.sql`AND "branchId" = ${query.branchId}::uuid`
    : caller.allBranchesAccess
      ? Prisma.empty
      : caller.branchIds.length > 0
        ? Prisma.sql`AND "branchId" = ANY(${caller.branchIds}::uuid[])`
        : Prisma.sql`AND FALSE`;

  const comparisonRows = await prisma.$queryRaw<
    Array<{
      currMonthNet: number;
      prevMonthNet: number;
      weeklyNet: number;
    }>
  >`
    SELECT
      COALESCE(SUM(CASE WHEN "paidAt" >= ${thisMonthStart} AND "paidAt" <= ${now} THEN "amountInr" - "refundedAmountInr" ELSE 0 END), 0)::float8 AS "currMonthNet",
      COALESCE(SUM(CASE WHEN "paidAt" >= ${prevMonthStart} AND "paidAt" < ${thisMonthStart} THEN "amountInr" - "refundedAmountInr" ELSE 0 END), 0)::float8 AS "prevMonthNet",
      COALESCE(SUM(CASE WHEN "paidAt" >= ${weekAgo} AND "paidAt" <= ${now} THEN "amountInr" - "refundedAmountInr" ELSE 0 END), 0)::float8 AS "weeklyNet"
    FROM "payments"
    WHERE "organizationId" = ${caller.organizationId}::uuid
      ${branchSqlFilter}
      AND "status"::text IN ('SUCCESS', 'PAID', 'PARTIALLY_REFUNDED')
      AND "paidAt" >= ${Math.min(prevMonthStart.getTime(), weekAgo.getTime()) === weekAgo.getTime() ? weekAgo : prevMonthStart}
  `;

  const row = comparisonRows[0];
  const currentMonthNet = Number(row?.currMonthNet ?? 0);
  const previousMonthNet = Number(row?.prevMonthNet ?? 0);
  const weeklyNet = Number(row?.weeklyNet ?? 0);
  const monthOverMonthGrowthPct =
    previousMonthNet > 0
      ? round2(((currentMonthNet - previousMonthNet) / previousMonthNet) * 100)
      : currentMonthNet > 0
        ? 100
        : 0;

  return {
    billingSummary: billing,
    paymentMethodBreakdown: {
      items: billing.paymentMethodBreakdown.map((m) => ({
        method: m.method,
        transactionCount: m.count,
        grossCollectedInr: m.grossInr,
        refundedInr: m.refundedInr,
        netRevenueInr: m.netInr,
      })),
    },
    comparisons: {
      weeklyNetRevenueInr: round2(weeklyNet),
      currentMonthNetRevenueInr: round2(currentMonthNet),
      previousMonthNetRevenueInr: round2(previousMonthNet),
      monthOverMonthGrowthPct,
    },
  };
}

export async function getMembershipAnalytics(caller: AuthenticatedContext, query: AnalyticsFilterQuery) {
  const scope = buildBranchScope(caller, query.branchId);
  const now = new Date();
  const in7Days = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  const monthAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

  const [byStatus, expiringThisWeek, newLast30d, renewedLast30d] = await Promise.all([
    prisma.membership.groupBy({
      by: ["status"],
      where: { organizationId: caller.organizationId, ...scope },
      _count: { _all: true },
    }),
    prisma.membership.count({
      where: {
        organizationId: caller.organizationId,
        ...scope,
        status: MembershipStatus.ACTIVE,
        endDate: { gte: now, lte: in7Days },
      },
    }),
    prisma.membership.count({
      where: {
        organizationId: caller.organizationId,
        ...scope,
        createdAt: { gte: monthAgo },
      },
    }),
    prisma.membership.count({
      where: {
        organizationId: caller.organizationId,
        ...scope,
        renewedFromId: { not: null },
        createdAt: { gte: monthAgo },
      },
    }),
  ]);

  const statusMap: Record<string, number> = {};
  for (const r of byStatus) statusMap[r.status] = r._count._all;

  const active = statusMap.ACTIVE ?? 0;
  const expired = statusMap.EXPIRED ?? 0;
  const frozen = statusMap.FROZEN ?? 0;
  const cancelled = statusMap.CANCELLED ?? 0;
  const renewalDenominator = active + expired + cancelled;
  const retentionRatePct =
    renewalDenominator > 0 ? round2(((active + frozen) / (renewalDenominator + frozen)) * 100) : 100;
  const renewalRatePct =
    renewedLast30d + expired > 0 ? round2((renewedLast30d / (renewedLast30d + expired)) * 100) : 100;

  return {
    activeMemberships: active,
    expiredMemberships: expired,
    frozenMemberships: frozen,
    cancelledMemberships: cancelled,
    pendingPaymentMemberships: statusMap.PENDING_PAYMENT ?? 0,
    expiringThisWeek,
    newMembershipsLast30Days: newLast30d,
    renewedLast30Days: renewedLast30d,
    retentionRatePct,
    renewalRatePct,
  };
}

export async function getAttendanceAnalytics(caller: AuthenticatedContext, query: AnalyticsFilterQuery) {
  return getAttendanceDashboard(caller, {
    branchId: query.branchId,
    dateFrom: query.dateFrom,
    dateTo: query.dateTo,
  });
}

export async function getMemberRetentionAnalytics(
  caller: AuthenticatedContext,
  query: AnalyticsFilterQuery
) {
  const scope = buildBranchScope(caller, query.branchId);
  const now = new Date();
  const d14Ago = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);
  const d30Ago = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

  const [totalMembers, activeMembers, expiredMembers, inactive14dCount, visitedLast30d] =
    await Promise.all([
      prisma.member.count({
        where: { organizationId: caller.organizationId, deletedAt: null, ...scope },
      }),
      prisma.member.count({
        where: { organizationId: caller.organizationId, deletedAt: null, status: "ACTIVE", ...scope },
      }),
      prisma.member.count({
        where: { organizationId: caller.organizationId, deletedAt: null, status: "EXPIRED", ...scope },
      }),
      prisma.member.count({
        where: {
          organizationId: caller.organizationId,
          deletedAt: null,
          status: "ACTIVE",
          ...scope,
          OR: [{ lastVisitAt: null }, { lastVisitAt: { lt: d14Ago } }],
        },
      }),
      prisma.member.count({
        where: {
          organizationId: caller.organizationId,
          deletedAt: null,
          status: "ACTIVE",
          ...scope,
          lastVisitAt: { gte: d30Ago },
        },
      }),
    ]);

  return {
    totalMembers,
    activeMembers,
    expiredMembers,
    inactive14PlusDaysCount: inactive14dCount,
    visitedLast30DaysCount: visitedLast30d,
    activeEngagementPct: activeMembers > 0 ? round2((visitedLast30d / activeMembers) * 100) : 0,
  };
}

export async function getLeadConversionAnalytics(
  caller: AuthenticatedContext,
  query: AnalyticsFilterQuery
) {
  return getCrmDashboard(caller, {
    branchId: query.branchId,
    dateFrom: query.dateFrom,
    dateTo: query.dateTo,
  });
}

export async function getBranchPerformanceAnalytics(
  caller: AuthenticatedContext,
  query: AnalyticsFilterQuery
) {
  if (query.branchId && !caller.allBranchesAccess && !caller.branchIds.includes(query.branchId)) {
    throw new AppError("Forbidden: you do not have access to this branch", 403);
  }

  const branchIdFilter = query.branchId
    ? { id: query.branchId }
    : caller.allBranchesAccess
      ? {}
      : { id: { in: caller.branchIds } };
  const entityBranchScope = query.branchId
    ? { branchId: query.branchId }
    : caller.allBranchesAccess
      ? {}
      : { branchId: { in: caller.branchIds } };

  const dateFilter =
    query.dateFrom || query.dateTo
      ? {
          paidAt: {
            ...(query.dateFrom ? { gte: new Date(query.dateFrom) } : {}),
            ...(query.dateTo ? { lte: new Date(query.dateTo) } : {}),
          },
        }
      : {};

  const [branches, memberGroups, membershipGroups, revenueGroups, duesGroups, leadGroups] =
    await Promise.all([
      prisma.branch.findMany({
        where: { organizationId: caller.organizationId, deletedAt: null, ...branchIdFilter },
        select: { id: true, code: true, name: true, city: true, capacity: true, monthlyRevenueTarget: true },
        orderBy: { name: "asc" },
      }),
      prisma.member.groupBy({
        by: ["branchId"],
        where: { organizationId: caller.organizationId, deletedAt: null, status: "ACTIVE", ...entityBranchScope },
        _count: { _all: true },
      }),
      prisma.membership.groupBy({
        by: ["branchId"],
        where: { organizationId: caller.organizationId, status: "ACTIVE", ...entityBranchScope },
        _count: { _all: true },
      }),
      prisma.payment.groupBy({
        by: ["branchId"],
        where: {
          organizationId: caller.organizationId,
          status: { in: ["SUCCESS", "PAID", "PARTIALLY_REFUNDED"] },
          ...entityBranchScope,
          ...dateFilter,
        },
        _sum: { amountInr: true, refundedAmountInr: true },
      }),
      prisma.invoice.groupBy({
        by: ["branchId"],
        where: {
          organizationId: caller.organizationId,
          status: { in: ["ISSUED", "PARTIALLY_PAID", "PENDING", "OVERDUE"] },
          balanceDueInr: { gt: 0 },
          ...entityBranchScope,
        },
        _sum: { balanceDueInr: true },
      }),
      prisma.lead.groupBy({
        by: ["branchId", "stage"],
        where: { organizationId: caller.organizationId, deletedAt: null, isArchived: false, ...entityBranchScope },
        _count: { _all: true },
      }),
    ]);

  const activeMemberMap = new Map(memberGroups.map((g) => [g.branchId, g._count._all]));
  const activeMembershipMap = new Map(membershipGroups.map((g) => [g.branchId, g._count._all]));
  const revenueMap = new Map(
    revenueGroups.map((g) => [
      g.branchId,
      round2(Number(g._sum.amountInr ?? 0) - Number(g._sum.refundedAmountInr ?? 0)),
    ])
  );
  const duesMap = new Map(duesGroups.map((g) => [g.branchId, round2(Number(g._sum.balanceDueInr ?? 0))]));

  const leadTotalsMap = new Map<string, number>();
  const convertedLeadsMap = new Map<string, number>();
  for (const g of leadGroups) {
    leadTotalsMap.set(g.branchId, (leadTotalsMap.get(g.branchId) ?? 0) + g._count._all);
    if (g.stage === "CONVERTED") {
      convertedLeadsMap.set(g.branchId, (convertedLeadsMap.get(g.branchId) ?? 0) + g._count._all);
    }
  }

  return branches
    .map((b) => {
      const totalLeads = leadTotalsMap.get(b.id) ?? 0;
      const convertedLeads = convertedLeadsMap.get(b.id) ?? 0;
      return {
        branchId: b.id,
        branchCode: b.code,
        branchName: b.name,
        city: b.city,
        monthlyRevenueTargetInr: Number(b.monthlyRevenueTarget),
        activeMembers: activeMemberMap.get(b.id) ?? 0,
        activeMemberships: activeMembershipMap.get(b.id) ?? 0,
        netRevenueInr: revenueMap.get(b.id) ?? 0,
        outstandingDuesInr: duesMap.get(b.id) ?? 0,
        totalLeads,
        convertedLeads,
        leadConversionRatePct: totalLeads > 0 ? round2((convertedLeads / totalLeads) * 100) : 0,
      };
    })
    .sort((a, b) => b.netRevenueInr - a.netRevenueInr);
}

export async function getTrainerPerformanceAnalytics(
  caller: AuthenticatedContext,
  query: AnalyticsFilterQuery
) {
  const scope = buildBranchScope(caller, query.branchId);
  const trainers = await prisma.trainer.findMany({
    where: { organizationId: caller.organizationId, deletedAt: null, ...scope },
    select: {
      id: true,
      employeeCode: true,
      fullName: true,
      specialty: true,
      branchId: true,
      status: true,
      _count: {
        select: {
          assignments: { where: { status: AssignmentStatus.ACTIVE } },
          classSessions: true,
          fitnessAssessments: true,
          workoutAssignments: { where: { status: AssignmentStatus.ACTIVE } },
        },
      },
    },
    orderBy: { fullName: "asc" },
  });

  return trainers.map((t) => ({
    trainerId: t.id,
    employeeCode: t.employeeCode,
    fullName: t.fullName,
    specialty: t.specialty,
    branchId: t.branchId,
    status: t.status,
    activeAssignedMembers: t._count.assignments,
    totalClassSessions: t._count.classSessions,
    fitnessAssessmentsLogged: t._count.fitnessAssessments,
    activeWorkoutPlansManaged: t._count.workoutAssignments,
  }));
}

export async function getPaymentCollectionAnalytics(
  caller: AuthenticatedContext,
  query: AnalyticsFilterQuery
) {
  const [methods, dues] = await Promise.all([
    getPaymentMethodReport(caller, {
      branchId: query.branchId,
      dateFrom: query.dateFrom,
      dateTo: query.dateTo,
      page: 1,
      limit: 20,
    }),
    getDuesReport(caller, false, {
      branchId: query.branchId,
      page: query.page ?? 1,
      limit: query.limit ?? 20,
    }),
  ]);
  return { paymentMethods: methods, dues };
}

export async function getAutomationPerformanceAnalytics(
  caller: AuthenticatedContext,
  query: AnalyticsFilterQuery
) {
  return getAutomationDashboard(caller, { branchId: query.branchId });
}

export async function getConsolidatedAnalyticsOverview(
  caller: AuthenticatedContext,
  query: AnalyticsFilterQuery
) {
  return appCache.getOrSet(
    orgCacheKey(caller.organizationId, "analytics", analyticsCacheSuffix("overview", caller, query)),
    20_000,
    async () => {
      const [revenue, memberships, retention, leads, branches, trainers] = await Promise.all([
        getRevenueAnalytics(caller, query),
        getMembershipAnalytics(caller, query),
        getMemberRetentionAnalytics(caller, query),
        getLeadConversionAnalytics(caller, query),
        getBranchPerformanceAnalytics(caller, query),
        getTrainerPerformanceAnalytics(caller, query),
      ]);

      return {
        revenue,
        memberships,
        retention,
        leads,
        branches,
        trainers,
      };
    }
  );
}
