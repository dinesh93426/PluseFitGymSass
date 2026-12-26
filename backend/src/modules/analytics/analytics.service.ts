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
  const paymentMethods = await getPaymentMethodReport(caller, {
    branchId: query.branchId,
    dateFrom: query.dateFrom,
    dateTo: query.dateTo,
    page: 1,
    limit: 20,
  });

  const org = await prisma.organization.findFirst({
    where: { id: caller.organizationId },
    select: { timezone: true },
  });
  const tz = org?.timezone ?? "Asia/Kolkata";
  const now = new Date();
  const parts = getZonedDateParts(now, tz);
  const thisMonthStart = zonedStartOfDayUtc(parts.year, parts.month, 1, tz);
  const prevMonthStart = zonedStartOfDayUtc(
    parts.month === 1 ? parts.year - 1 : parts.year,
    parts.month === 1 ? 12 : parts.month - 1,
    1,
    tz
  );
  const scope = buildBranchScope(caller, query.branchId);

  const [currMonthAgg, prevMonthAgg, weeklyAgg] = await Promise.all([
    prisma.payment.aggregate({
      where: {
        organizationId: caller.organizationId,
        ...scope,
        status: { in: ["SUCCESS", "PAID", "PARTIALLY_REFUNDED"] },
        paidAt: { gte: thisMonthStart, lte: now },
      },
      _sum: { amountInr: true, refundedAmountInr: true },
      _count: { _all: true },
    }),
    prisma.payment.aggregate({
      where: {
        organizationId: caller.organizationId,
        ...scope,
        status: { in: ["SUCCESS", "PAID", "PARTIALLY_REFUNDED"] },
        paidAt: { gte: prevMonthStart, lt: thisMonthStart },
      },
      _sum: { amountInr: true, refundedAmountInr: true },
      _count: { _all: true },
    }),
    prisma.payment.aggregate({
      where: {
        organizationId: caller.organizationId,
        ...scope,
        status: { in: ["SUCCESS", "PAID", "PARTIALLY_REFUNDED"] },
        paidAt: { gte: new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000), lte: now },
      },
      _sum: { amountInr: true, refundedAmountInr: true },
    }),
  ]);

  const currentMonthNet =
    Number(currMonthAgg._sum.amountInr ?? 0) - Number(currMonthAgg._sum.refundedAmountInr ?? 0);
  const previousMonthNet =
    Number(prevMonthAgg._sum.amountInr ?? 0) - Number(prevMonthAgg._sum.refundedAmountInr ?? 0);
  const monthOverMonthGrowthPct =
    previousMonthNet > 0
      ? round2(((currentMonthNet - previousMonthNet) / previousMonthNet) * 100)
      : currentMonthNet > 0
        ? 100
        : 0;

  return {
    billingSummary: billing,
    paymentMethodBreakdown: paymentMethods,
    comparisons: {
      weeklyNetRevenueInr: round2(
        Number(weeklyAgg._sum.amountInr ?? 0) - Number(weeklyAgg._sum.refundedAmountInr ?? 0)
      ),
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

  const branchWhere: Prisma.BranchWhereInput = {
    organizationId: caller.organizationId,
    deletedAt: null,
    ...(query.branchId
      ? { id: query.branchId }
      : caller.allBranchesAccess
        ? {}
        : { id: { in: caller.branchIds } }),
  };

  const branches = await prisma.branch.findMany({
    where: branchWhere,
    select: { id: true, code: true, name: true, city: true, capacity: true, monthlyRevenueTarget: true },
    orderBy: { name: "asc" },
  });

  const dateFilter =
    query.dateFrom || query.dateTo
      ? {
          paidAt: {
            ...(query.dateFrom ? { gte: new Date(query.dateFrom) } : {}),
            ...(query.dateTo ? { lte: new Date(query.dateTo) } : {}),
          },
        }
      : {};

  const rows = await Promise.all(
    branches.map(async (b) => {
      const [activeMembers, activeMemberships, revenueAgg, duesAgg, leadsCount, convertedLeads] =
        await Promise.all([
          prisma.member.count({
            where: { organizationId: caller.organizationId, branchId: b.id, deletedAt: null, status: "ACTIVE" },
          }),
          prisma.membership.count({
            where: { organizationId: caller.organizationId, branchId: b.id, status: "ACTIVE" },
          }),
          prisma.payment.aggregate({
            where: {
              organizationId: caller.organizationId,
              branchId: b.id,
              status: { in: ["SUCCESS", "PAID", "PARTIALLY_REFUNDED"] },
              ...dateFilter,
            },
            _sum: { amountInr: true, refundedAmountInr: true },
          }),
          prisma.invoice.aggregate({
            where: {
              organizationId: caller.organizationId,
              branchId: b.id,
              status: { in: ["ISSUED", "PARTIALLY_PAID", "PENDING", "OVERDUE"] },
              balanceDueInr: { gt: 0 },
            },
            _sum: { balanceDueInr: true },
          }),
          prisma.lead.count({
            where: { organizationId: caller.organizationId, branchId: b.id, deletedAt: null, isArchived: false },
          }),
          prisma.lead.count({
            where: {
              organizationId: caller.organizationId,
              branchId: b.id,
              deletedAt: null,
              isArchived: false,
              stage: "CONVERTED",
            },
          }),
        ]);

      const netRevenueInr = round2(
        Number(revenueAgg._sum.amountInr ?? 0) - Number(revenueAgg._sum.refundedAmountInr ?? 0)
      );

      return {
        branchId: b.id,
        branchCode: b.code,
        branchName: b.name,
        city: b.city,
        monthlyRevenueTargetInr: Number(b.monthlyRevenueTarget),
        activeMembers,
        activeMemberships,
        netRevenueInr,
        outstandingDuesInr: round2(Number(duesAgg._sum.balanceDueInr ?? 0)),
        totalLeads: leadsCount,
        convertedLeads,
        leadConversionRatePct: leadsCount > 0 ? round2((convertedLeads / leadsCount) * 100) : 0,
      };
    })
  );

  return rows.sort((a, b) => b.netRevenueInr - a.netRevenueInr);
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
  const [revenue, memberships, retention] = await Promise.all([
    getRevenueAnalytics(caller, query),
    getMembershipAnalytics(caller, query),
    getMemberRetentionAnalytics(caller, query),
  ]);
  const [leads, branches, trainers] = await Promise.all([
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
