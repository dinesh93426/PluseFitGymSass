import {
  AiPriority,
  AiRecommendationStatus,
  AiRiskLevel,
  MembershipStatus,
  Prisma,
} from "@prisma/client";
import { prisma } from "../../config/database";
import { AuthenticatedContext } from "../../middleware/tenantContext";
import { recordAuditLog } from "../../services/audit.service";
import { AppError } from "../../utils/apiResponse";
import * as analyticsService from "../analytics/analytics.service";
import {
  detectLowAttendanceMembers,
  getAttendanceDashboard,
} from "../attendance/attendance.analytics";
import { calculateLeadScore } from "../crm/crm.scoring";
import { getCrmDashboard } from "../crm/crm.analytics";
import { getZonedDateParts, zonedStartOfDayUtc } from "../memberships/membership.utils";
import {
  computeBusinessHealthScore,
  computeMemberChurnRisk,
  computeRenewalInsight,
  computeRevenueForecast,
  MonthlyRevenuePoint,
} from "./ai.scoring";
import { AiScopeQuery, ListRecommendationsQuery, TriggerAiJobInput } from "./ai.validation";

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

function daysBetween(a: Date, b: Date): number {
  return Math.floor((b.getTime() - a.getTime()) / (24 * 60 * 60 * 1000));
}

// -----------------------------------------------------------------------------
// MEMBER CHURN & RENEWAL INTELLIGENCE
// -----------------------------------------------------------------------------

async function evaluateMembersForScope(
  caller: AuthenticatedContext,
  branchId?: string,
  memberIdFilter?: string
) {
  const scope = buildBranchScope(caller, branchId);
  const now = new Date();
  const d30Ago = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const d60Ago = new Date(now.getTime() - 60 * 24 * 60 * 60 * 1000);

  const members = await prisma.member.findMany({
    where: {
      organizationId: caller.organizationId,
      deletedAt: null,
      status: { notIn: ["ARCHIVED", "SUSPENDED"] },
      ...scope,
      ...(memberIdFilter ? { id: memberIdFilter } : {}),
    },
    select: {
      id: true,
      branchId: true,
      memberCode: true,
      fullName: true,
      status: true,
      lastVisitAt: true,
      branch: { select: { id: true, name: true } },
      memberships: {
        orderBy: { endDate: "desc" },
        take: 5,
        select: {
          id: true,
          status: true,
          endDate: true,
          finalAmountInr: true,
          renewedFromId: true,
          membershipPlan: { select: { name: true } },
        },
      },
      invoices: {
        where: { status: { in: ["ISSUED", "PARTIALLY_PAID", "OVERDUE"] } },
        select: { balanceDueInr: true, dueDate: true },
      },
      attendanceRecords: {
        where: {
          checkInTime: { gte: d60Ago },
          status: { in: ["CHECKED_IN", "CHECKED_OUT", "GRANTED"] },
        },
        select: { checkInTime: true },
      },
      classBookings: {
        where: {
          createdAt: { gte: d30Ago },
          status: { in: ["CONFIRMED", "ATTENDED"] },
        },
        select: { id: true },
      },
    },
    take: memberIdFilter ? 1 : 250,
  });

  if (memberIdFilter && members.length === 0) {
    throw new AppError("Member not found in authorized branches", 404);
  }

  return members.map((m) => {
    const visitCount30d = m.attendanceRecords.filter((a) => a.checkInTime >= d30Ago).length;
    const prevVisitCount30d = m.attendanceRecords.filter(
      (a) => a.checkInTime >= d60Ago && a.checkInTime < d30Ago
    ).length;

    const latestVisit =
      m.lastVisitAt ??
      (m.attendanceRecords.length > 0
        ? m.attendanceRecords.reduce(
            (max, cur) => (cur.checkInTime > max ? cur.checkInTime : max),
            m.attendanceRecords[0]!.checkInTime
          )
        : null);
    const daysSinceLastVisit = latestVisit ? Math.max(0, daysBetween(latestVisit, now)) : null;

    const activeOrLatestMembership =
      m.memberships.find((ms) => ms.status === "ACTIVE" || ms.status === "FROZEN") ??
      m.memberships[0] ??
      null;
    const daysToExpiry = activeOrLatestMembership
      ? daysBetween(now, activeOrLatestMembership.endDate)
      : null;
    const renewalCount = m.memberships.filter((ms) => Boolean(ms.renewedFromId)).length;

    const overdueInvoices = m.invoices.filter((inv) => inv.dueDate < now);
    const overdueAmountInr = overdueInvoices.reduce((s, i) => s + Number(i.balanceDueInr), 0);
    const daysPastDue =
      overdueInvoices.length > 0
        ? Math.max(...overdueInvoices.map((i) => Math.max(0, daysBetween(i.dueDate, now))))
        : 0;

    const churn = computeMemberChurnRisk({
      visitCount30d,
      prevVisitCount30d,
      daysSinceLastVisit,
      daysToExpiry,
      renewalCount,
      overdueAmountInr,
      daysPastDue,
      classBookings30d: m.classBookings.length,
      memberStatus: m.status,
    });

    const renewal = computeRenewalInsight({
      churn,
      daysToExpiry,
      renewalCount,
      overdueAmountInr,
      visitCount30d,
    });

    return {
      memberId: m.id,
      memberCode: m.memberCode,
      memberName: m.fullName,
      branchId: m.branchId,
      branchName: m.branch.name,
      memberStatus: m.status,
      membershipPlanName: activeOrLatestMembership?.membershipPlan.name ?? null,
      membershipValueInr: activeOrLatestMembership ? Number(activeOrLatestMembership.finalAmountInr) : 0,
      membershipExpiry: activeOrLatestMembership?.endDate ?? null,
      daysToExpiry,
      lastAttendance: latestVisit,
      daysSinceLastVisit,
      visitCount30d,
      prevVisitCount30d,
      overdueAmountInr: round2(overdueAmountInr),
      riskScore: churn.score,
      riskLevel: churn.riskLevel,
      mainFactors: churn.factors,
      recommendedAction: churn.recommendedAction,
      disclaimer: churn.disclaimer,
      renewalInsight: renewal,
    };
  });
}

export async function getChurnRiskList(caller: AuthenticatedContext, query: AiScopeQuery) {
  const evaluated = await evaluateMembersForScope(caller, query.branchId);
  const sorted = evaluated.sort((a, b) => b.riskScore - a.riskScore);
  const total = sorted.length;
  const skip = (query.page - 1) * query.limit;
  const items = sorted.slice(skip, skip + query.limit).map((e) => ({
    memberId: e.memberId,
    memberCode: e.memberCode,
    memberName: e.memberName,
    branchId: e.branchId,
    branchName: e.branchName,
    riskScore: e.riskScore,
    riskCategory: e.riskLevel,
    mainContributingFactors: e.mainFactors,
    lastAttendance: e.lastAttendance,
    membershipExpiry: e.membershipExpiry,
    recommendedAction: e.recommendedAction,
    disclaimer: e.disclaimer,
  }));

  return {
    items,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function getMemberChurnRisk(caller: AuthenticatedContext, memberId: string) {
  const rows = await evaluateMembersForScope(caller, undefined, memberId);
  const e = rows[0]!;
  return {
    memberId: e.memberId,
    memberCode: e.memberCode,
    memberName: e.memberName,
    branchId: e.branchId,
    branchName: e.branchName,
    riskScore: e.riskScore,
    riskCategory: e.riskLevel,
    mainContributingFactors: e.mainFactors,
    lastAttendance: e.lastAttendance,
    membershipExpiry: e.membershipExpiry,
    recommendedAction: e.recommendedAction,
    disclaimer: e.disclaimer,
  };
}

export async function getChurnRiskSummary(caller: AuthenticatedContext, branchId?: string) {
  const evaluated = await evaluateMembersForScope(caller, branchId);
  let high = 0;
  let medium = 0;
  let low = 0;
  let revenueAtRiskInr = 0;

  for (const e of evaluated) {
    if (e.riskLevel === "HIGH") {
      high += 1;
      revenueAtRiskInr += e.membershipValueInr;
    } else if (e.riskLevel === "MEDIUM") {
      medium += 1;
      revenueAtRiskInr += e.membershipValueInr * 0.4;
    } else {
      low += 1;
    }
  }

  return {
    totalMembersEvaluated: evaluated.length,
    highRiskCount: high,
    mediumRiskCount: medium,
    lowRiskCount: low,
    estimatedRevenueAtRiskInr: round2(revenueAtRiskInr),
    disclaimer:
      "Estimated risk counts & exposure derived from heuristic scoring; advisory only.",
  };
}

export async function getRenewalInsightsList(caller: AuthenticatedContext, query: AiScopeQuery) {
  const evaluated = await evaluateMembersForScope(caller, query.branchId);
  const candidates = evaluated
    .filter((e) => e.membershipExpiry !== null)
    .sort((a, b) => (a.daysToExpiry ?? 999) - (b.daysToExpiry ?? 999) || b.riskScore - a.riskScore);
  const total = candidates.length;
  const skip = (query.page - 1) * query.limit;

  return {
    items: candidates.slice(skip, skip + query.limit).map((e) => ({
      memberId: e.memberId,
      memberCode: e.memberCode,
      memberName: e.memberName,
      membershipPlanName: e.membershipPlanName,
      membershipExpiry: e.membershipExpiry,
      daysToExpiry: e.daysToExpiry,
      renewalRiskCategory: e.renewalInsight.renewalRiskCategory,
      reasons: e.renewalInsight.reasons,
      suggestedFollowUpTiming: e.renewalInsight.suggestedFollowUpTiming,
      recommendedRetentionAction: e.renewalInsight.recommendedRetentionAction,
      disclaimer: e.renewalInsight.disclaimer,
    })),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function getMemberRenewalInsight(caller: AuthenticatedContext, memberId: string) {
  const rows = await evaluateMembersForScope(caller, undefined, memberId);
  const e = rows[0]!;
  return {
    memberId: e.memberId,
    memberCode: e.memberCode,
    memberName: e.memberName,
    membershipPlanName: e.membershipPlanName,
    membershipExpiry: e.membershipExpiry,
    daysToExpiry: e.daysToExpiry,
    renewalRiskCategory: e.renewalInsight.renewalRiskCategory,
    reasons: e.renewalInsight.reasons,
    suggestedFollowUpTiming: e.renewalInsight.suggestedFollowUpTiming,
    recommendedRetentionAction: e.renewalInsight.recommendedRetentionAction,
    disclaimer: e.renewalInsight.disclaimer,
  };
}

// -----------------------------------------------------------------------------
// REVENUE FORECASTING
// -----------------------------------------------------------------------------

async function buildMonthlyRevenueSeries(
  organizationId: string,
  branchScope: { branchId?: string | { in: string[] } },
  tz: string,
  monthsBack = 6
): Promise<MonthlyRevenuePoint[]> {
  const now = new Date();
  const parts = getZonedDateParts(now, tz);
  const startMonthIndex = parts.month - monthsBack;
  const startYear = parts.year + Math.floor((startMonthIndex - 1) / 12);
  const normMonth = ((((startMonthIndex - 1) % 12) + 12) % 12) + 1;
  const rangeStart = zonedStartOfDayUtc(startYear, normMonth, 1, tz);

  const payments = await prisma.payment.findMany({
    where: {
      organizationId,
      ...branchScope,
      status: { in: ["SUCCESS", "PAID", "PARTIALLY_REFUNDED"] },
      paidAt: { gte: rangeStart, lte: now },
    },
    select: { paidAt: true, amountInr: true, refundedAmountInr: true },
  });

  const buckets = new Map<string, number>();
  for (const p of payments) {
    const dp = getZonedDateParts(p.paidAt, tz);
    const key = `${dp.year}-${String(dp.month).padStart(2, "0")}`;
    const net = Number(p.amountInr) - Number(p.refundedAmountInr);
    buckets.set(key, (buckets.get(key) ?? 0) + net);
  }

  return Array.from(buckets.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, revenueInr]) => ({ month, revenueInr: round2(revenueInr) }));
}

export async function getRevenueForecastOverview(caller: AuthenticatedContext, branchId?: string) {
  const scope = buildBranchScope(caller, branchId);
  const org = await prisma.organization.findFirst({
    where: { id: caller.organizationId },
    select: { timezone: true },
  });
  const tz = org?.timezone ?? "Asia/Kolkata";
  const now = new Date();
  const nextMonthEnd = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

  const [monthlySeries, expiringAgg, overdueAgg] = await Promise.all([
    buildMonthlyRevenueSeries(caller.organizationId, scope, tz, 6),
    prisma.membership.aggregate({
      where: {
        organizationId: caller.organizationId,
        ...scope,
        status: MembershipStatus.ACTIVE,
        endDate: { gte: now, lte: nextMonthEnd },
      },
      _sum: { finalAmountInr: true },
    }),
    prisma.invoice.aggregate({
      where: {
        organizationId: caller.organizationId,
        ...scope,
        status: { in: ["ISSUED", "PARTIALLY_PAID", "OVERDUE"] },
        dueDate: { lt: now },
      },
      _sum: { balanceDueInr: true },
    }),
  ]);

  const parts = getZonedDateParts(nextMonthEnd, tz);
  const forecastPeriod = `${parts.year}-${String(parts.month).padStart(2, "0")}`;

  const forecast = computeRevenueForecast({
    monthlySeries,
    upcomingExpiringValueInr: Number(expiringAgg._sum.finalAmountInr ?? 0),
    overdueRecoveryInr: Number(overdueAgg._sum.balanceDueInr ?? 0),
    forecastPeriod,
  });

  return {
    timezone: tz,
    monthlyHistory: monthlySeries,
    ...forecast,
  };
}

export async function getMonthlyRevenueForecast(caller: AuthenticatedContext, branchId?: string) {
  const base = await getRevenueForecastOverview(caller, branchId);
  const projections = [];
  let runningBase = base.forecastedRevenueInr;
  const now = new Date();

  for (let i = 1; i <= 3; i += 1) {
    const dt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + i, 1));
    const period = dt.toISOString().slice(0, 7);
    const growthMultiplier = 1 + Math.max(-0.08, Math.min(0.12, base.expectedGrowthPct / 100)) * 0.5;
    runningBase = round2(Math.max(0, runningBase * (i === 1 ? 1 : growthMultiplier)));
    projections.push({
      forecastPeriod: period,
      forecastedRevenueInr: runningBase,
      confidenceLowInr: round2(Math.max(0, runningBase * 0.85)),
      confidenceHighInr: round2(runningBase * 1.15),
    });
  }

  return {
    ...base,
    monthlyProjections: projections,
  };
}

export async function getBranchRevenueComparisonForecast(caller: AuthenticatedContext) {
  const branches = await prisma.branch.findMany({
    where: {
      organizationId: caller.organizationId,
      deletedAt: null,
      ...(caller.allBranchesAccess ? {} : { id: { in: caller.branchIds } }),
    },
    select: { id: true, code: true, name: true },
    orderBy: { name: "asc" },
  });

  const rows = await Promise.all(
    branches.map(async (b) => {
      const f = await getRevenueForecastOverview(caller, b.id);
      return {
        branchId: b.id,
        branchCode: b.code,
        branchName: b.name,
        historicalRevenueInr: f.historicalRevenueInr,
        forecastedRevenueInr: f.forecastedRevenueInr,
        expectedGrowthPct: f.expectedGrowthPct,
        confidenceLowInr: f.confidenceLowInr,
        confidenceHighInr: f.confidenceHighInr,
        limitations: f.limitations,
      };
    })
  );

  return rows.sort((a, b) => b.forecastedRevenueInr - a.forecastedRevenueInr);
}

// -----------------------------------------------------------------------------
// LEAD CONVERSION INTELLIGENCE (NON-SENSITIVE FACTORS ONLY)
// -----------------------------------------------------------------------------

export async function getLeadInsightsList(caller: AuthenticatedContext, query: AiScopeQuery) {
  const scope = buildBranchScope(caller, query.branchId);
  const now = new Date();
  const leads = await prisma.lead.findMany({
    where: {
      organizationId: caller.organizationId,
      deletedAt: null,
      isArchived: false,
      stage: { notIn: ["CONVERTED", "LOST"] },
      ...scope,
    },
    include: {
      branch: { select: { id: true, name: true } },
      followUps: { where: { status: "COMPLETED" }, select: { id: true } },
      trials: { select: { status: true } },
    },
    orderBy: [{ score: "desc" }, { createdAt: "desc" }],
  });

  const scored = leads
    .map((l) => {
      const result = calculateLeadScore({
        source: l.source,
        stage: l.stage,
        interestPlan: l.interestPlan,
        interestedPlanId: l.interestedPlanId,
        estimatedValueInr: Number(l.estimatedValueInr),
        lastContactedAt: l.lastContactedAt,
        completedFollowUps: l.followUps.length,
        trials: l.trials,
        referenceNow: now,
      });

      const hoursSinceContact = l.lastContactedAt
        ? Math.floor((now.getTime() - l.lastContactedAt.getTime()) / (60 * 60 * 1000))
        : null;

      let suggestedNextAction = "Follow up via phone/WhatsApp to understand fitness goals.";
      let recommendedFollowUpTiming = "Within 24 hours";
      if (l.stage === "TRIAL_COMPLETED" || l.stage === "NEGOTIATION") {
        suggestedNextAction = "Present closing membership offer and resolve plan objections.";
        recommendedFollowUpTiming = "Today (high closing intent)";
      } else if (l.stage === "NEW" || hoursSinceContact === null || hoursSinceContact >= 48) {
        suggestedNextAction = "Make initial qualification call and propose a complimentary studio trial.";
        recommendedFollowUpTiming = "Immediate (next 2 hours)";
      } else if (result.category === "HOT") {
        suggestedNextAction = "Book studio visit or lock preferred plan start date.";
        recommendedFollowUpTiming = "Within 4 hours";
      }

      return {
        leadId: l.id,
        leadNumber: l.leadNumber,
        leadName: l.fullName,
        branchId: l.branchId,
        branchName: l.branch.name,
        stage: l.stage,
        leadPriority: l.priority,
        conversionScore: result.score,
        engagementLevel: result.category,
        mainReasons: result.reasons,
        suggestedNextAction,
        recommendedFollowUpTiming,
      };
    })
    .sort((a, b) => b.conversionScore - a.conversionScore);

  const total = scored.length;
  const skip = (query.page - 1) * query.limit;
  return {
    items: scored.slice(skip, skip + query.limit),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function getLeadInsightById(caller: AuthenticatedContext, leadId: string) {
  const lead = await prisma.lead.findFirst({
    where: { id: leadId, organizationId: caller.organizationId, deletedAt: null },
    include: {
      branch: { select: { id: true, name: true } },
      followUps: { where: { status: "COMPLETED" }, select: { id: true } },
      trials: { select: { status: true } },
    },
  });
  if (!lead) throw new AppError("Lead not found in your organization", 404);
  if (!caller.allBranchesAccess && !caller.branchIds.includes(lead.branchId)) {
    throw new AppError("Forbidden: lead belongs to an unassigned branch", 403);
  }

  const scored = calculateLeadScore({
    source: lead.source,
    stage: lead.stage,
    interestPlan: lead.interestPlan,
    interestedPlanId: lead.interestedPlanId,
    estimatedValueInr: Number(lead.estimatedValueInr),
    lastContactedAt: lead.lastContactedAt,
    completedFollowUps: lead.followUps.length,
    trials: lead.trials,
  });

  return {
    leadId: lead.id,
    leadNumber: lead.leadNumber,
    leadName: lead.fullName,
    branchId: lead.branchId,
    branchName: lead.branch.name,
    stage: lead.stage,
    leadPriority: lead.priority,
    conversionScore: scored.score,
    engagementLevel: scored.category,
    mainReasons: scored.reasons,
    suggestedNextAction:
      lead.stage === "CONVERTED"
        ? "Already converted — transition to onboarding & welcome workflow."
        : "Follow up on preferred plan and schedule trial/tour.",
    recommendedFollowUpTiming: lead.stage === "CONVERTED" ? "Completed" : "Within 24 hours",
  };
}

export async function getLeadConversionSummary(caller: AuthenticatedContext, branchId?: string) {
  const [crmDash, list] = await Promise.all([
    getCrmDashboard(caller, { branchId }),
    getLeadInsightsList(caller, { branchId, page: 1, limit: 100 }),
  ]);

  const byEngagement = { HOT: 0, WARM: 0, COLD: 0 };
  for (const l of list.items) {
    byEngagement[l.engagementLevel] += 1;
  }

  return {
    ...crmDash,
    activePipelineDistribution: byEngagement,
    topPriorityLeads: list.items.slice(0, 5),
  };
}

// -----------------------------------------------------------------------------
// ATTENDANCE INTELLIGENCE
// -----------------------------------------------------------------------------

export async function getAttendanceInsightsOverview(
  caller: AuthenticatedContext,
  branchId?: string
) {
  const scope = buildBranchScope(caller, branchId);
  const [dashboard, lowAttendance, classAttCount, recentCheckIns] = await Promise.all([
    getAttendanceDashboard(caller, { branchId }),
    detectLowAttendanceMembers(caller, branchId),
    prisma.classAttendance.count({
      where: { organizationId: caller.organizationId, status: "PRESENT", ...scope },
    }),
    prisma.attendance.groupBy({
      by: ["memberId"],
      where: {
        organizationId: caller.organizationId,
        ...scope,
        checkInTime: { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) },
        status: { in: ["CHECKED_IN", "CHECKED_OUT", "GRANTED"] },
      },
      _count: { _all: true },
      orderBy: { _count: { memberId: "desc" } },
      take: 5,
    }),
  ]);

  const topMemberIds = recentCheckIns.map((r) => r.memberId);
  const topMembersData =
    topMemberIds.length > 0
      ? await prisma.member.findMany({
          where: { id: { in: topMemberIds } },
          select: { id: true, memberCode: true, fullName: true },
        })
      : [];
  const memMap = new Map(topMembersData.map((m) => [m.id, m]));

  const inactiveStopped = lowAttendance.filter((m) => (m.daysSinceLastVisit ?? 999) >= 14);
  const decliningVisits = lowAttendance.filter(
    (m) => m.recent14DayVisits < m.prior14DayVisits && m.prior14DayVisits >= 2
  );
  const validPlanLowUsage = lowAttendance.filter((m) => m.recent14DayVisits <= 2);

  return {
    dashboard,
    classAttendancePresentTotal: classAttCount,
    mostActiveMembers: recentCheckIns.map((r) => ({
      memberId: r.memberId,
      memberCode: memMap.get(r.memberId)?.memberCode ?? "",
      fullName: memMap.get(r.memberId)?.fullName ?? "Member",
      visitsLast30Days: r._count._all,
    })),
    decliningVisitsCount: decliningVisits.length,
    stoppedAttendingCount: inactiveStopped.length,
    validMembershipLowUsageCount: validPlanLowUsage.length,
    inactiveSamples: inactiveStopped.slice(0, 10),
    explanation: `Detected ${inactiveStopped.length} members inactive >= 14 days and ${decliningVisits.length} members with declining 30-day visit trends.`,
  };
}

export async function getInactiveMembersInsight(caller: AuthenticatedContext, branchId?: string) {
  const flagged = await detectLowAttendanceMembers(caller, branchId);
  return {
    count: flagged.length,
    members: flagged,
  };
}

export async function getPeakHoursInsight(caller: AuthenticatedContext, branchId?: string) {
  const dashboard = await getAttendanceDashboard(caller, { branchId });
  const morningCheckIns = dashboard.peakAttendanceHours
    .filter((h) => h.hour >= 5 && h.hour < 12)
    .reduce((s, h) => s + h.checkIns, 0);
  const afternoonCheckIns = dashboard.peakAttendanceHours
    .filter((h) => h.hour >= 12 && h.hour < 17)
    .reduce((s, h) => s + h.checkIns, 0);
  const eveningCheckIns = dashboard.peakAttendanceHours
    .filter((h) => h.hour >= 17 && h.hour <= 23)
    .reduce((s, h) => s + h.checkIns, 0);

  return {
    peakHours: dashboard.peakAttendanceHours,
    morningVsEvening: { morningCheckIns, afternoonCheckIns, eveningCheckIns },
    branchOverview: dashboard.branchWiseAttendance,
  };
}

// -----------------------------------------------------------------------------
// BUSINESS HEALTH SCORE
// -----------------------------------------------------------------------------

export async function getBusinessHealthScore(caller: AuthenticatedContext, branchId?: string) {
  const [revenue, memberships, retention] = await Promise.all([
    analyticsService.getRevenueAnalytics(caller, { branchId }),
    analyticsService.getMembershipAnalytics(caller, { branchId }),
    analyticsService.getMemberRetentionAnalytics(caller, { branchId }),
  ]);
  const [leads, billing] = await Promise.all([
    analyticsService.getLeadConversionAnalytics(caller, { branchId }),
    analyticsService.getPaymentCollectionAnalytics(caller, { branchId }),
  ]);

  const totalCollected = billing.paymentMethods.items.reduce(
    (sum, item) => sum + item.grossCollectedInr,
    0
  );
  const totalOutstanding = billing.dues.summary.totalOutstandingInr ?? 0;
  const collectionRatePct =
    totalCollected + totalOutstanding > 0
      ? round2((totalCollected / (totalCollected + totalOutstanding)) * 100)
      : 100;

  return computeBusinessHealthScore({
    revenueGrowthPct: revenue.comparisons.monthOverMonthGrowthPct,
    retentionRatePct: memberships.retentionRatePct,
    attendanceEngagementPct: retention.activeEngagementPct,
    leadConversionPct: leads.conversionRatePct,
    collectionRatePct,
    renewalRatePct: memberships.renewalRatePct,
  });
}

// -----------------------------------------------------------------------------
// AI RECOMMENDATIONS ENGINE (DEDUPLICATED)
// -----------------------------------------------------------------------------

interface CandidateRecommendation {
  dedupKey: string;
  title: string;
  description: string;
  priority: AiPriority;
  category: string;
  relatedEntityType?: string;
  relatedEntityId?: string;
  supportingMetrics: Record<string, unknown>;
  suggestedAction: string;
}

export async function generateAndUpsertRecommendations(
  caller: AuthenticatedContext,
  branchId?: string
) {
  const scope = buildBranchScope(caller, branchId);
  const now = new Date();
  const branchTag = branchId ?? "ALL";

  const [churnSummary, overdueInvoices, expiringMemberships] = await Promise.all([
    getChurnRiskSummary(caller, branchId),
    prisma.invoice.findMany({
      where: {
        organizationId: caller.organizationId,
        ...scope,
        status: { in: ["ISSUED", "PARTIALLY_PAID", "OVERDUE"] },
        dueDate: { lt: now },
        balanceDueInr: { gt: 0 },
      },
      select: { id: true, balanceDueInr: true },
    }),
    prisma.membership.findMany({
      where: {
        organizationId: caller.organizationId,
        ...scope,
        status: "ACTIVE",
        endDate: { gte: now, lte: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000) },
        renewedTo: { none: {} },
      },
      select: { id: true, finalAmountInr: true },
    }),
  ]);
  const [leadInsights, inactiveMembers, revenueAnalytics] = await Promise.all([
    getLeadInsightsList(caller, { branchId, page: 1, limit: 20 }),
    detectLowAttendanceMembers(caller, branchId),
    analyticsService.getRevenueAnalytics(caller, { branchId }),
  ]);

  const candidates: CandidateRecommendation[] = [];

  const urgentLeads = leadInsights.items.filter(
    (l) => l.engagementLevel === "HOT" || l.leadPriority === "URGENT" || l.leadPriority === "HIGH"
  );
  if (urgentLeads.length > 0) {
    candidates.push({
      dedupKey: `rec:hot-leads:${branchTag}`,
      title: `Follow up with ${urgentLeads.length} high-priority lead(s)`,
      description: `You have ${urgentLeads.length} high-priority/hot leads waiting in the pipeline who could convert this week.`,
      priority: "HIGH",
      category: "CRM",
      relatedEntityType: "Lead",
      relatedEntityId: urgentLeads[0]?.leadId,
      supportingMetrics: {
        highPriorityCount: urgentLeads.length,
        topLeadNames: urgentLeads.slice(0, 5).map((l) => l.leadName),
      },
      suggestedAction: "Assign front-desk/sales staff to contact the top 5 leads today.",
    });
  }

  if (expiringMemberships.length > 0) {
    const expiringVal = expiringMemberships.reduce((s, m) => s + Number(m.finalAmountInr), 0);
    candidates.push({
      dedupKey: `rec:expiring-week:${branchTag}`,
      title: `Review ${expiringMemberships.length} membership(s) expiring within 7 days`,
      description: `INR ${round2(expiringVal)} in recurring renewals are up for renewal this week.`,
      priority: "HIGH",
      category: "MEMBERSHIPS",
      supportingMetrics: { count: expiringMemberships.length, totalValueInr: round2(expiringVal) },
      suggestedAction: "Send renewal reminders or trigger the 7-day WhatsApp renewal automation.",
    });
  }

  if (overdueInvoices.length > 0) {
    const overdueSum = overdueInvoices.reduce((s, i) => s + Number(i.balanceDueInr), 0);
    candidates.push({
      dedupKey: `rec:overdue-payments:${branchTag}`,
      title: `Follow up on ${overdueInvoices.length} overdue payment(s)`,
      description: `INR ${round2(overdueSum)} across overdue invoices remains uncollected.`,
      priority: overdueSum >= 10000 ? "URGENT" : "HIGH",
      category: "FINANCE",
      supportingMetrics: { overdueInvoiceCount: overdueInvoices.length, totalOverdueInr: round2(overdueSum) },
      suggestedAction: "Send payment due reminders and review partial-payment options at reception.",
    });
  }

  const inactive14 = inactiveMembers.filter((m) => (m.daysSinceLastVisit ?? 999) >= 14);
  if (inactive14.length > 0) {
    candidates.push({
      dedupKey: `rec:inactive-14d:${branchTag}`,
      title: `Re-engage ${inactive14.length} member(s) inactive for 14+ days`,
      description: `Members with zero check-ins in 14+ days have elevated churn risk.`,
      priority: inactive14.length >= 10 ? "HIGH" : "MEDIUM",
      category: "RETENTION",
      supportingMetrics: { inactive14Count: inactive14.length },
      suggestedAction: "Schedule trainer check-in calls or offer a complimentary fitness reassessment.",
    });
  }

  if (churnSummary.highRiskCount > 0) {
    candidates.push({
      dedupKey: `rec:high-churn:${branchTag}`,
      title: `Prioritize outreach to ${churnSummary.highRiskCount} high-churn-risk member(s)`,
      description: `Estimated INR ${churnSummary.estimatedRevenueAtRiskInr} is exposed across high-risk accounts.`,
      priority: "HIGH",
      category: "RETENTION",
      supportingMetrics: churnSummary,
      suggestedAction: "Review the Churn Risk report and assign trainers for personal check-ins.",
    });
  }

  if (revenueAnalytics.comparisons.monthOverMonthGrowthPct < -10) {
    candidates.push({
      dedupKey: `rec:rev-decline:${branchTag}`,
      title: "Investigate monthly revenue decline",
      description: `Current month collections are down ${Math.abs(revenueAnalytics.comparisons.monthOverMonthGrowthPct)}% vs last month.`,
      priority: "URGENT",
      category: "REVENUE",
      supportingMetrics: revenueAnalytics.comparisons,
      suggestedAction: "Compare branch collections, pending dues, and renewal conversion rates.",
    });
  }

  // Idempotent creation/update without reopening already COMPLETED or DISMISSED items
  const results = [];
  for (const c of candidates) {
    const existing = await prisma.aIRecommendation.findUnique({
      where: {
        organizationId_dedupKey: {
          organizationId: caller.organizationId,
          dedupKey: c.dedupKey,
        },
      },
    });
    if (existing) {
      if (existing.status === AiRecommendationStatus.OPEN) {
        const updated = await prisma.aIRecommendation.update({
          where: { id: existing.id },
          data: {
            title: c.title,
            description: c.description,
            priority: c.priority,
            supportingMetricsJson: c.supportingMetrics as Prisma.InputJsonValue,
            suggestedAction: c.suggestedAction,
          },
        });
        results.push(updated);
      } else {
        results.push(existing);
      }
    } else {
      const created = await prisma.aIRecommendation.create({
        data: {
          organizationId: caller.organizationId,
          branchId: branchId ?? null,
          dedupKey: c.dedupKey,
          title: c.title,
          description: c.description,
          priority: c.priority,
          category: c.category,
          relatedEntityType: c.relatedEntityType ?? null,
          relatedEntityId: c.relatedEntityId ?? null,
          supportingMetricsJson: c.supportingMetrics as Prisma.InputJsonValue,
          suggestedAction: c.suggestedAction,
          status: AiRecommendationStatus.OPEN,
        },
      });
      results.push(created);
    }
  }

  return results;
}

export async function getRecommendations(
  caller: AuthenticatedContext,
  query: ListRecommendationsQuery
) {
  if (query.branchId && !caller.allBranchesAccess && !caller.branchIds.includes(query.branchId)) {
    throw new AppError("Forbidden: you do not have access to this branch", 403);
  }

  await generateAndUpsertRecommendations(caller, query.branchId);

  const where: Prisma.AIRecommendationWhereInput = {
    organizationId: caller.organizationId,
    ...(query.branchId
      ? { branchId: query.branchId }
      : caller.allBranchesAccess
        ? {}
        : { OR: [{ branchId: { in: caller.branchIds } }, { branchId: null }] }),
    ...(query.status ? { status: query.status } : {}),
    ...(query.priority ? { priority: query.priority } : {}),
    ...(query.category ? { category: { equals: query.category, mode: "insensitive" } } : {}),
  };

  const skip = (query.page - 1) * query.limit;
  const [total, items] = await Promise.all([
    prisma.aIRecommendation.count({ where }),
    prisma.aIRecommendation.findMany({
      where,
      orderBy: [{ status: "asc" }, { priority: "desc" }, { createdAt: "desc" }],
      skip,
      take: query.limit,
    }),
  ]);

  return {
    items,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function getRecommendationById(caller: AuthenticatedContext, id: string) {
  const rec = await prisma.aIRecommendation.findFirst({
    where: { id, organizationId: caller.organizationId },
  });
  if (!rec) throw new AppError("AI recommendation not found", 404);
  if (rec.branchId && !caller.allBranchesAccess && !caller.branchIds.includes(rec.branchId)) {
    throw new AppError("Forbidden: recommendation belongs to an unassigned branch", 403);
  }
  return rec;
}

export async function updateRecommendationStatus(
  caller: AuthenticatedContext,
  id: string,
  status: "COMPLETED" | "DISMISSED",
  ipAddress?: string
) {
  const existing = await getRecommendationById(caller, id);
  const now = new Date();
  const updated = await prisma.aIRecommendation.update({
    where: { id: existing.id },
    data: {
      status,
      actedByUserId: caller.userId,
      ...(status === "COMPLETED" ? { completedAt: now } : { dismissedAt: now }),
    },
  });

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: `AI_RECOMMENDATION_${status}`,
    targetType: "AIRecommendation",
    targetId: updated.id,
    ipAddress,
  });

  return updated;
}

// -----------------------------------------------------------------------------
// DAILY BUSINESS SUMMARY & SCHEDULED BULLMQ INSIGHT WORKER PROCESSOR
// -----------------------------------------------------------------------------

export async function getDailyBusinessSummary(
  caller: AuthenticatedContext,
  branchId?: string
) {
  const scope = buildBranchScope(caller, branchId);
  const org = await prisma.organization.findFirst({
    where: { id: caller.organizationId },
    select: { name: true, timezone: true },
  });
  const tz = org?.timezone ?? "Asia/Kolkata";
  const now = new Date();
  const todayParts = getZonedDateParts(now, tz);
  const todayStart = zonedStartOfDayUtc(todayParts.year, todayParts.month, todayParts.day, tz);
  const in7Days = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

  const [
    revTodayAgg,
    newMembersToday,
    newLeadsToday,
    attendanceToday,
    upcomingExpiries7d,
    outstandingInvoicesAgg,
    pendingFollowUps,
    churnSummary,
    recommendations,
  ] = await Promise.all([
    prisma.payment.aggregate({
      where: {
        organizationId: caller.organizationId,
        ...scope,
        status: { in: ["SUCCESS", "PAID", "PARTIALLY_REFUNDED"] },
        paidAt: { gte: todayStart, lte: now },
      },
      _sum: { amountInr: true, refundedAmountInr: true },
    }),
    prisma.member.count({
      where: {
        organizationId: caller.organizationId,
        ...scope,
        deletedAt: null,
        createdAt: { gte: todayStart },
      },
    }),
    prisma.lead.count({
      where: {
        organizationId: caller.organizationId,
        ...scope,
        deletedAt: null,
        createdAt: { gte: todayStart },
      },
    }),
    prisma.attendance.count({
      where: {
        organizationId: caller.organizationId,
        ...scope,
        checkInTime: { gte: todayStart, lte: now },
        status: { in: ["CHECKED_IN", "CHECKED_OUT", "GRANTED"] },
      },
    }),
    prisma.membership.count({
      where: {
        organizationId: caller.organizationId,
        ...scope,
        status: "ACTIVE",
        endDate: { gte: now, lte: in7Days },
      },
    }),
    prisma.invoice.aggregate({
      where: {
        organizationId: caller.organizationId,
        ...scope,
        status: { in: ["ISSUED", "PARTIALLY_PAID", "OVERDUE"] },
      },
      _sum: { balanceDueInr: true },
    }),
    prisma.followUp.count({
      where: {
        organizationId: caller.organizationId,
        status: "PENDING",
        scheduledAt: { lte: new Date(todayStart.getTime() + 24 * 60 * 60 * 1000) },
        lead: { deletedAt: null, isArchived: false, ...scope },
      },
    }),
    getChurnRiskSummary(caller, branchId),
    generateAndUpsertRecommendations(caller, branchId),
  ]);

  const revenueTodayInr = round2(
    Number(revTodayAgg._sum.amountInr ?? 0) - Number(revTodayAgg._sum.refundedAmountInr ?? 0)
  );
  const outstandingInr = round2(Number(outstandingInvoicesAgg._sum.balanceDueInr ?? 0));

  const alerts: string[] = [];
  if (churnSummary.highRiskCount > 0) {
    alerts.push(`${churnSummary.highRiskCount} member(s) flagged HIGH churn risk`);
  }
  if (upcomingExpiries7d > 0) {
    alerts.push(`${upcomingExpiries7d} membership(s) expire within the next 7 days`);
  }
  if (outstandingInr > 0) {
    alerts.push(`INR ${outstandingInr} total outstanding invoice balance`);
  }
  if (pendingFollowUps > 0) {
    alerts.push(`${pendingFollowUps} CRM follow-up(s) due or overdue today`);
  }

  return {
    organizationName: org?.name ?? "Gym",
    timezone: tz,
    date: `${todayParts.year}-${String(todayParts.month).padStart(2, "0")}-${String(todayParts.day).padStart(2, "0")}`,
    revenueCollectedTodayInr: revenueTodayInr,
    newMembersToday,
    newLeadsToday,
    attendanceToday,
    upcomingMembershipExpiries7d: upcomingExpiries7d,
    outstandingPaymentsInr: outstandingInr,
    highRiskMembersCount: churnSummary.highRiskCount,
    pendingFollowUpsToday: pendingFollowUps,
    alerts,
    recommendedPriorities: recommendations.filter((r) => r.status === "OPEN").slice(0, 5),
    deliveryReadyNote:
      "Summary generated cleanly without dispatching external WhatsApp messages directly.",
  };
}

function systemAiCaller(organizationId: string, branchId?: string): AuthenticatedContext {
  return {
    userId: "00000000-0000-0000-0000-000000000000",
    organizationId,
    fullName: "PulseFit AI Scheduler",
    email: "ai-scheduler@pulsefit.internal",
    roles: ["GYM_OWNER"],
    permissions: [
      "analytics.view",
      "ai.insights.view",
      "ai.forecasts.view",
      "ai.recommendations.view",
      "ai.recommendations.manage",
      "billing.reports",
      "crm.analytics",
      "attendance.analytics",
    ],
    branchIds: branchId ? [branchId] : [],
    allBranchesAccess: true,
  };
}

export async function runScheduledAiInsightJob(params: {
  organizationId: string;
  jobType: TriggerAiJobInput["jobType"];
  branchId?: string;
}) {
  const caller = systemAiCaller(params.organizationId, params.branchId);
  const outcomes: Record<string, unknown> = {};

  if (params.jobType === "ALL" || params.jobType === "CHURN_RISK") {
    const rows = await evaluateMembersForScope(caller, params.branchId);
    for (const r of rows.slice(0, 50)) {
      await prisma.churnRiskAssessment.create({
        data: {
          organizationId: params.organizationId,
          branchId: r.branchId,
          memberId: r.memberId,
          riskScore: r.riskScore,
          riskLevel: r.riskLevel as AiRiskLevel,
          factorsJson: r.mainFactors,
          lastAttendanceAt: r.lastAttendance,
          membershipExpiryAt: r.membershipExpiry,
          recommendedAction: r.recommendedAction,
        },
      });
    }
    outcomes.churnAssessmentsRecorded = Math.min(50, rows.length);
  }

  if (params.jobType === "ALL" || params.jobType === "REVENUE_FORECAST") {
    const forecast = await getRevenueForecastOverview(caller, params.branchId);
    await prisma.revenueForecast.create({
      data: {
        organizationId: params.organizationId,
        branchId: params.branchId ?? null,
        forecastPeriod: forecast.forecastPeriod,
        granularity: "MONTHLY",
        historicalRevenueInr: forecast.historicalRevenueInr,
        forecastedRevenueInr: forecast.forecastedRevenueInr,
        growthPct: forecast.expectedGrowthPct,
        confidenceLowInr: forecast.confidenceLowInr,
        confidenceHighInr: forecast.confidenceHighInr,
        factorsJson: forecast.contributingFactors,
        limitations: forecast.limitations,
      },
    });
    outcomes.revenueForecastRecorded = forecast.forecastPeriod;
  }

  if (params.jobType === "ALL" || params.jobType === "DAILY_SUMMARY") {
    const summary = await getDailyBusinessSummary(caller, params.branchId);
    const health = await getBusinessHealthScore(caller, params.branchId);

    await Promise.all([
      prisma.businessHealthSnapshot.create({
        data: {
          organizationId: params.organizationId,
          branchId: params.branchId ?? null,
          overallScore: health.overallScore,
          categoryScoresJson: health.categoryScores,
          strongAreas: health.strongAreas,
          weakAreas: health.weakAreas,
          risksJson: health.risks,
          recommendedActionsJson: health.recommendedActions,
        },
      }),
      prisma.aIInsight.create({
        data: {
          organizationId: params.organizationId,
          branchId: params.branchId ?? null,
          category: "DAILY_SUMMARY",
          title: `Daily Business Digest (${summary.date})`,
          summary: `Revenue today: INR ${summary.revenueCollectedTodayInr} | Attendance: ${summary.attendanceToday} | High-risk members: ${summary.highRiskMembersCount}`,
          metricsJson: summary as unknown as Prisma.InputJsonValue,
        },
      }),
      prisma.notification.create({
        data: {
          organizationId: params.organizationId,
          title: `AI Daily Summary (${summary.date})`,
          description: `${summary.alerts[0] ?? "All core business KPIs updated"}`,
          type: "AI",
          href: "/ai-assistant",
        },
      }),
    ]);

    outcomes.dailySummaryDate = summary.date;
    outcomes.businessHealthScore = health.overallScore;
  }

  if (params.jobType === "ALL" || params.jobType === "RECOMMENDATIONS" || params.jobType === "RENEWAL_RISK" || params.jobType === "LEAD_PRIORITY") {
    const recs = await generateAndUpsertRecommendations(caller, params.branchId);
    outcomes.recommendationsCount = recs.length;
  }

  return outcomes;
}
