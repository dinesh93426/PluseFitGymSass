import { FreezeStatus, MemberStatus, MembershipStatus, PaymentStatus, Prisma } from "@prisma/client";
import { prisma } from "../../config/database";
import { recordAuditLog } from "../../services/audit.service";
import { AuthenticatedContext } from "../../middleware/tenantContext";
import { AppError } from "../../utils/apiResponse";
import { cancelPendingMembershipReminders } from "../automations/automations.service";
import { invalidateOrgAnalyticsCache } from "../../utils/cache";
import { resolveTrainerScopeId } from "../members/members.utils";
import {
  addCalendarDaysInZone,
  calculateExpiryDateInZone,
  computePlanPricing,
  getDaysUntilInZone,
  getZonedDateParts,
  zonedEndOfDayUtc,
  zonedStartOfDayUtc,
} from "./membership.utils";
import {
  AssignMembershipInput,
  ExpiringMembershipsQuery,
  FreezeMembershipInput,
  ListMembershipsQuery,
  RenewMembershipInput,
  ResumeMembershipInput,
  TransferMembershipInput,
} from "./memberships.validation";

function isPlanAvailableAtBranch(
  plan: { accessScope: string; allowedBranchIds: string[] },
  branchId: string
): boolean {
  if (plan.allowedBranchIds.length > 0) {
    return plan.allowedBranchIds.includes(branchId);
  }
  return true;
}

function resolveInitialMembershipStatus(
  paymentStatus: PaymentStatus,
  allowPendingActivation: boolean
): MembershipStatus {
  if (paymentStatus === "PAID") {
    return "ACTIVE";
  }
  return allowPendingActivation ? "ACTIVE" : "PENDING_PAYMENT";
}

type SerializableMembership = Prisma.MembershipGetPayload<object> & {
  member?: {
    id: string;
    memberCode: string;
    fullName: string;
    phone: string;
    email: string | null;
    status: MemberStatus;
  };
  branch?: { id: string; code: string; name: string };
  membershipPlan?: {
    id: string;
    code: string;
    name: string;
    durationValue: number;
    durationUnit: string;
    durationDays: number;
    freezeLimitDays: number;
    freezeAvailable: boolean;
    transferAvailable: boolean;
  };
};

function serializeMembership(ms: SerializableMembership, timeZone = "Asia/Kolkata") {
  return {
    id: ms.id,
    organizationId: ms.organizationId,
    branchId: ms.branchId,
    branch: ms.branch,
    memberId: ms.memberId,
    member: ms.member,
    membershipPlanId: ms.membershipPlanId,
    membershipPlan: ms.membershipPlan,
    startDate: ms.startDate,
    endDate: ms.endDate,
    remainingDays: getDaysUntilInZone(ms.endDate, new Date(), timeZone),
    basePriceInr: Number(ms.basePriceInr),
    registrationFeeInr: Number(ms.registrationFeeInr),
    discountInr: Number(ms.discountInr),
    taxAmountInr: Number(ms.taxAmountInr),
    finalAmountInr: Number(ms.finalAmountInr),
    paymentStatus: ms.paymentStatus,
    paymentReference: ms.paymentReference,
    freezeDaysUsed: ms.freezeDaysUsed,
    frozenUntil: ms.frozenUntil,
    renewedFromId: ms.renewedFromId,
    idempotencyKey: ms.idempotencyKey,
    createdByUserId: ms.createdByUserId,
    notes: ms.notes,
    status: ms.status,
    createdAt: ms.createdAt,
    updatedAt: ms.updatedAt,
  };
}

export async function assignMembership(
  caller: AuthenticatedContext,
  input: AssignMembershipInput,
  headerIdempotencyKey?: string,
  ipAddress?: string
) {
  const idempotencyKey = input.idempotencyKey ?? headerIdempotencyKey;

  if (idempotencyKey) {
    const replay = await prisma.membership.findUnique({
      where: {
        organizationId_idempotencyKey: {
          organizationId: caller.organizationId,
          idempotencyKey,
        },
      },
      include: {
        member: { select: { id: true, memberCode: true, fullName: true, phone: true, email: true, status: true } },
        branch: { select: { id: true, code: true, name: true } },
        membershipPlan: { select: { id: true, code: true, name: true, durationValue: true, durationUnit: true, durationDays: true, freezeLimitDays: true, freezeAvailable: true, transferAvailable: true } },
      },
    });
    if (replay) {
      return { idempotentReplay: true, membership: serializeMembership(replay) };
    }
  }

  const org = await prisma.organization.findFirst({
    where: { id: caller.organizationId, deletedAt: null },
    select: { id: true, timezone: true, allowPendingPaymentActivation: true },
  });
  if (!org) throw new AppError("Organization not found", 404);

  try {
    const created = await prisma.$transaction(
      async (tx) => {
        const member = await tx.member.findFirst({
          where: {
            id: input.memberId,
            organizationId: caller.organizationId,
            deletedAt: null,
            status: { not: "ARCHIVED" },
          },
        });
        if (!member) {
          throw new AppError("Member not found in your organization", 404);
        }

        const targetBranchId = input.branchId ?? member.branchId;
        if (!caller.allBranchesAccess && !caller.branchIds.includes(targetBranchId)) {
          throw new AppError("Forbidden: you do not have access to this branch", 403);
        }

        const branch = await tx.branch.findFirst({
          where: { id: targetBranchId, organizationId: caller.organizationId, deletedAt: null },
          select: { id: true, name: true },
        });
        if (!branch) {
          throw new AppError("Branch not found in your organization", 404);
        }

        const plan = await tx.membershipPlan.findFirst({
          where: {
            id: input.membershipPlanId,
            organizationId: caller.organizationId,
            deletedAt: null,
          },
        });
        if (!plan) {
          throw new AppError("Membership plan not found in your organization", 404);
        }
        if (!plan.isActive) {
          throw new AppError("Selected membership plan is inactive", 400);
        }
        if (!isPlanAvailableAtBranch(plan, targetBranchId)) {
          throw new AppError("Selected membership plan is not available at this branch", 400);
        }

        const pricing = computePlanPricing({
          basePriceInr: Number(plan.priceInr),
          registrationFeeInr: Number(plan.setupFeeInr),
          discountInr: input.discountInr ?? Number(plan.defaultDiscountInr),
          gstPct: Number(plan.gstPct),
        });

        const rawStart = input.startDate ? new Date(input.startDate) : new Date();
        const startParts = getZonedDateParts(rawStart, org.timezone);
        const startDate = zonedStartOfDayUtc(
          startParts.year,
          startParts.month,
          startParts.day,
          org.timezone
        );
        const endDate = calculateExpiryDateInZone({
          startDate,
          durationValue: plan.durationValue,
          durationUnit: plan.durationUnit,
          timeZone: org.timezone,
        });

        const status = resolveInitialMembershipStatus(
          input.paymentStatus,
          org.allowPendingPaymentActivation
        );

        const membership = await tx.membership.create({
          data: {
            organizationId: caller.organizationId,
            branchId: targetBranchId,
            memberId: member.id,
            membershipPlanId: plan.id,
            startDate,
            endDate,
            basePriceInr: pricing.basePriceInr,
            registrationFeeInr: pricing.registrationFeeInr,
            discountInr: pricing.discountInr,
            taxAmountInr: pricing.taxAmountInr,
            finalAmountInr: pricing.finalAmountInr,
            paymentStatus: input.paymentStatus,
            paymentReference: input.paymentReference ?? null,
            idempotencyKey: idempotencyKey ?? null,
            createdByUserId: caller.userId,
            notes: input.notes ?? null,
            status,
          },
          include: {
            member: { select: { id: true, memberCode: true, fullName: true, phone: true, email: true, status: true } },
            branch: { select: { id: true, code: true, name: true } },
            membershipPlan: { select: { id: true, code: true, name: true, durationValue: true, durationUnit: true, durationDays: true, freezeLimitDays: true, freezeAvailable: true, transferAvailable: true } },
          },
        });

        if (status === "ACTIVE") {
          await tx.member.update({
            where: { id: member.id },
            data: { status: MemberStatus.ACTIVE },
          });
        }

        await tx.memberActivity.create({
          data: {
            organizationId: caller.organizationId,
            branchId: targetBranchId,
            memberId: member.id,
            actorUserId: caller.userId,
            type: "MEMBERSHIP_ASSIGNED",
            title: `Assigned plan: ${plan.name}`,
            description: `Status: ${status}, Valid ${startDate.toISOString().slice(0, 10)} to ${endDate.toISOString().slice(0, 10)}, Total ₹${pricing.finalAmountInr}`,
            metadata: {
              membershipId: membership.id,
              planId: plan.id,
              status,
              finalAmountInr: pricing.finalAmountInr,
            },
          },
        });

        return membership;
      },
      { timeout: 20000, maxWait: 10000 }
    );

    await recordAuditLog({
      organizationId: caller.organizationId,
      actorUserId: caller.userId,
      action: "MEMBERSHIP_ASSIGNED",
      targetType: "Membership",
      targetId: created.id,
      metadata: {
        memberId: created.memberId,
        planId: created.membershipPlanId,
        status: created.status,
      },
      ipAddress,
    });

    invalidateOrgAnalyticsCache(caller.organizationId);

    return { idempotentReplay: false, membership: serializeMembership(created, org.timezone) };
  } catch (err) {
    if (
      idempotencyKey &&
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      const replay = await prisma.membership.findUnique({
        where: {
          organizationId_idempotencyKey: {
            organizationId: caller.organizationId,
            idempotencyKey,
          },
        },
        include: {
          member: { select: { id: true, memberCode: true, fullName: true, phone: true, email: true, status: true } },
          branch: { select: { id: true, code: true, name: true } },
          membershipPlan: { select: { id: true, code: true, name: true, durationValue: true, durationUnit: true, durationDays: true, freezeLimitDays: true, freezeAvailable: true, transferAvailable: true } },
        },
      });
      if (replay) {
        return { idempotentReplay: true, membership: serializeMembership(replay, org.timezone) };
      }
    }
    throw err;
  }
}

export async function listMemberships(
  caller: AuthenticatedContext,
  query: ListMembershipsQuery
) {
  if (query.branchId && !caller.allBranchesAccess && !caller.branchIds.includes(query.branchId)) {
    throw new AppError("Forbidden: you do not have access to this branch", 403);
  }

  const trainerScopeId = await resolveTrainerScopeId(caller);
  const org = await prisma.organization.findFirst({
    where: { id: caller.organizationId },
    select: { timezone: true },
  });
  const tz = org?.timezone ?? "Asia/Kolkata";

  const where: Prisma.MembershipWhereInput = {
    organizationId: caller.organizationId,
    ...(query.memberId ? { memberId: query.memberId } : {}),
    ...(query.planId ? { membershipPlanId: query.planId } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.paymentStatus ? { paymentStatus: query.paymentStatus } : {}),
    ...(query.branchId
      ? { branchId: query.branchId }
      : caller.allBranchesAccess
        ? {}
        : { branchId: { in: caller.branchIds } }),
    ...(trainerScopeId ? { member: { assignedTrainerId: trainerScopeId } } : {}),
  };

  if (query.startDateFrom || query.startDateTo) {
    where.startDate = {
      ...(query.startDateFrom ? { gte: new Date(query.startDateFrom) } : {}),
      ...(query.startDateTo ? { lte: new Date(query.startDateTo) } : {}),
    };
  }

  if (query.endDateFrom || query.endDateTo) {
    where.endDate = {
      ...(query.endDateFrom ? { gte: new Date(query.endDateFrom) } : {}),
      ...(query.endDateTo ? { lte: new Date(query.endDateTo) } : {}),
    };
  }

  if (query.expiringWithinDays !== undefined) {
    const today = getZonedDateParts(new Date(), tz);
    const todayStart = zonedStartOfDayUtc(today.year, today.month, today.day, tz);
    const future = addCalendarDaysInZone(todayStart, query.expiringWithinDays, tz);
    const futureParts = getZonedDateParts(future, tz);
    const horizonEnd = zonedEndOfDayUtc(
      futureParts.year,
      futureParts.month,
      futureParts.day,
      tz
    );
    where.status = "ACTIVE";
    where.endDate = { gte: todayStart, lte: horizonEnd };
  }

  const skip = (query.page - 1) * query.limit;

  const [total, items] = await Promise.all([
    prisma.membership.count({ where }),
    prisma.membership.findMany({
      where,
      include: {
        member: { select: { id: true, memberCode: true, fullName: true, phone: true, email: true, status: true } },
        branch: { select: { id: true, code: true, name: true } },
        membershipPlan: { select: { id: true, code: true, name: true, durationValue: true, durationUnit: true, durationDays: true, freezeLimitDays: true, freezeAvailable: true, transferAvailable: true } },
      },
      orderBy: { [query.sortBy]: query.sortOrder },
      skip,
      take: query.limit,
    }),
  ]);

  return {
    items: items.map((m) => serializeMembership(m, tz)),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function getMembershipById(caller: AuthenticatedContext, membershipId: string) {
  const trainerScopeId = await resolveTrainerScopeId(caller);
  const org = await prisma.organization.findFirst({
    where: { id: caller.organizationId },
    select: { timezone: true },
  });
  const tz = org?.timezone ?? "Asia/Kolkata";

  const ms = await prisma.membership.findFirst({
    where: { id: membershipId, organizationId: caller.organizationId },
    include: {
      member: {
        select: {
          id: true,
          memberCode: true,
          fullName: true,
          phone: true,
          email: true,
          status: true,
          assignedTrainerId: true,
        },
      },
      branch: { select: { id: true, code: true, name: true } },
      membershipPlan: {
        select: {
          id: true,
          code: true,
          name: true,
          durationValue: true,
          durationUnit: true,
          durationDays: true,
          freezeLimitDays: true,
          freezeAvailable: true,
          transferAvailable: true,
        },
      },
      freezes: { orderBy: { createdAt: "desc" } },
      transfers: {
        orderBy: { transferDate: "desc" },
        include: {
          fromBranch: { select: { id: true, name: true, code: true } },
          toBranch: { select: { id: true, name: true, code: true } },
        },
      },
      renewedFrom: { select: { id: true, startDate: true, endDate: true, status: true } },
      renewedTo: { select: { id: true, startDate: true, endDate: true, status: true } },
    },
  });

  if (!ms) {
    throw new AppError("Membership not found", 404);
  }
  if (!caller.allBranchesAccess && !caller.branchIds.includes(ms.branchId)) {
    throw new AppError("Forbidden: membership belongs to an unassigned branch", 403);
  }
  if (trainerScopeId && ms.member.assignedTrainerId !== trainerScopeId) {
    throw new AppError("Forbidden: trainer cannot access unassigned member records", 403);
  }

  return {
    ...serializeMembership(ms, tz),
    freezes: ms.freezes,
    transfers: ms.transfers,
    renewedFrom: ms.renewedFrom,
    renewedTo: ms.renewedTo,
  };
}

export async function getExpiringMemberships(
  caller: AuthenticatedContext,
  query: ExpiringMembershipsQuery
) {
  if (query.branchId && !caller.allBranchesAccess && !caller.branchIds.includes(query.branchId)) {
    throw new AppError("Forbidden: you do not have access to this branch", 403);
  }

  const trainerScopeId = await resolveTrainerScopeId(caller);
  const org = await prisma.organization.findFirst({
    where: { id: caller.organizationId },
    select: { timezone: true },
  });
  const tz = org?.timezone ?? "Asia/Kolkata";
  const today = getZonedDateParts(new Date(), tz);
  const todayStart = zonedStartOfDayUtc(today.year, today.month, today.day, tz);
  const todayEnd = zonedEndOfDayUtc(today.year, today.month, today.day, tz);

  const endAfterDays = (days: number) => {
    const d = addCalendarDaysInZone(todayStart, days, tz);
    const p = getZonedDateParts(d, tz);
    return zonedEndOfDayUtc(p.year, p.month, p.day, tz);
  };

  const baseScope: Prisma.MembershipWhereInput = {
    organizationId: caller.organizationId,
    ...(query.branchId
      ? { branchId: query.branchId }
      : caller.allBranchesAccess
        ? {}
        : { branchId: { in: caller.branchIds } }),
    ...(trainerScopeId ? { member: { assignedTrainerId: trainerScopeId } } : {}),
  };

  const expiredWhere: Prisma.MembershipWhereInput = {
    ...baseScope,
    OR: [{ status: "EXPIRED" }, { status: "ACTIVE", endDate: { lt: todayStart } }],
  };
  const todayWhere: Prisma.MembershipWhereInput = {
    ...baseScope,
    status: "ACTIVE",
    endDate: { gte: todayStart, lte: todayEnd },
  };
  const withinDaysWhere = (days: number): Prisma.MembershipWhereInput => ({
    ...baseScope,
    status: "ACTIVE",
    endDate: { gte: todayStart, lte: endAfterDays(days) },
  });

  let activeWhere: Prisma.MembershipWhereInput;
  if (query.bucket === "expired") {
    activeWhere = expiredWhere;
  } else if (query.bucket === "today") {
    activeWhere = todayWhere;
  } else if (query.bucket === "3d") {
    activeWhere = withinDaysWhere(3);
  } else if (query.bucket === "15d") {
    activeWhere = withinDaysWhere(15);
  } else if (query.bucket === "30d") {
    activeWhere = withinDaysWhere(30);
  } else if (query.bucket === "7d") {
    activeWhere = withinDaysWhere(7);
  } else {
    activeWhere = withinDaysWhere(query.days ?? 7);
  }

  const skip = (query.page - 1) * query.limit;

  const [
    total,
    items,
    expiredCount,
    todayCount,
    in3Count,
    in7Count,
    in15Count,
    in30Count,
  ] = await Promise.all([
    prisma.membership.count({ where: activeWhere }),
    prisma.membership.findMany({
      where: activeWhere,
      include: {
        member: { select: { id: true, memberCode: true, fullName: true, phone: true, email: true, status: true } },
        branch: { select: { id: true, code: true, name: true } },
        membershipPlan: { select: { id: true, code: true, name: true, durationValue: true, durationUnit: true, durationDays: true, freezeLimitDays: true, freezeAvailable: true, transferAvailable: true } },
      },
      orderBy: { endDate: "asc" },
      skip,
      take: query.limit,
    }),
    prisma.membership.count({ where: expiredWhere }),
    prisma.membership.count({ where: todayWhere }),
    prisma.membership.count({ where: withinDaysWhere(3) }),
    prisma.membership.count({ where: withinDaysWhere(7) }),
    prisma.membership.count({ where: withinDaysWhere(15) }),
    prisma.membership.count({ where: withinDaysWhere(30) }),
  ]);

  return {
    timezone: tz,
    summary: {
      expired: expiredCount,
      today: todayCount,
      within3Days: in3Count,
      within7Days: in7Count,
      within15Days: in15Count,
      within30Days: in30Count,
    },
    items: items.map((m) => serializeMembership(m, tz)),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function getMembershipStats(caller: AuthenticatedContext, branchId?: string) {
  if (branchId && !caller.allBranchesAccess && !caller.branchIds.includes(branchId)) {
    throw new AppError("Forbidden: you do not have access to this branch", 403);
  }

  const trainerScopeId = await resolveTrainerScopeId(caller);
  const org = await prisma.organization.findFirst({
    where: { id: caller.organizationId },
    select: { timezone: true },
  });
  const tz = org?.timezone ?? "Asia/Kolkata";
  const today = getZonedDateParts(new Date(), tz);
  const todayStart = zonedStartOfDayUtc(today.year, today.month, today.day, tz);
  const plus7 = addCalendarDaysInZone(todayStart, 7, tz);
  const plus7Parts = getZonedDateParts(plus7, tz);
  const plus7End = zonedEndOfDayUtc(plus7Parts.year, plus7Parts.month, plus7Parts.day, tz);

  const scopeWhere: Prisma.MembershipWhereInput = {
    organizationId: caller.organizationId,
    ...(branchId
      ? { branchId }
      : caller.allBranchesAccess
        ? {}
        : { branchId: { in: caller.branchIds } }),
    ...(trainerScopeId ? { member: { assignedTrainerId: trainerScopeId } } : {}),
  };

  const [
    totalMemberships,
    activeMemberships,
    pendingPaymentMemberships,
    expiredMemberships,
    expiringMemberships,
    frozenMemberships,
    renewalCount,
    planGroups,
    plans,
  ] = await Promise.all([
    prisma.membership.count({ where: scopeWhere }),
    prisma.membership.count({ where: { ...scopeWhere, status: "ACTIVE" } }),
    prisma.membership.count({ where: { ...scopeWhere, status: "PENDING_PAYMENT" } }),
    prisma.membership.count({
      where: {
        ...scopeWhere,
        OR: [{ status: "EXPIRED" }, { status: "ACTIVE", endDate: { lt: todayStart } }],
      },
    }),
    prisma.membership.count({
      where: {
        ...scopeWhere,
        status: "ACTIVE",
        endDate: { gte: todayStart, lte: plus7End },
      },
    }),
    prisma.membership.count({ where: { ...scopeWhere, status: "FROZEN" } }),
    prisma.membership.count({ where: { ...scopeWhere, renewedFromId: { not: null } } }),
    prisma.membership.groupBy({
      by: ["membershipPlanId"],
      where: scopeWhere,
      _count: { _all: true },
      _sum: { finalAmountInr: true },
    }),
    prisma.membershipPlan.findMany({
      where: { organizationId: caller.organizationId },
      select: { id: true, code: true, name: true },
    }),
  ]);

  const planMap = new Map(plans.map((p) => [p.id, p]));

  return {
    totalMemberships,
    activeMemberships,
    pendingPaymentMemberships,
    expiredMemberships,
    expiringMemberships,
    frozenMemberships,
    renewalCount,
    membershipPlanDistribution: planGroups.map((g) => ({
      planId: g.membershipPlanId,
      planCode: planMap.get(g.membershipPlanId)?.code ?? "",
      planName: planMap.get(g.membershipPlanId)?.name ?? "Unknown",
      count: g._count._all,
      totalRevenueInr: Number(g._sum.finalAmountInr ?? 0),
    })),
  };
}

export async function renewMembership(
  caller: AuthenticatedContext,
  sourceMembershipId: string,
  input: RenewMembershipInput,
  headerIdempotencyKey?: string,
  ipAddress?: string
) {
  const idempotencyKey = input.idempotencyKey ?? headerIdempotencyKey;

  const org = await prisma.organization.findFirst({
    where: { id: caller.organizationId, deletedAt: null },
    select: { id: true, timezone: true, allowPendingPaymentActivation: true },
  });
  if (!org) throw new AppError("Organization not found", 404);

  const includeSpec = {
    member: { select: { id: true, memberCode: true, fullName: true, phone: true, email: true, status: true } },
    branch: { select: { id: true, code: true, name: true } },
    membershipPlan: {
      select: {
        id: true,
        code: true,
        name: true,
        durationValue: true,
        durationUnit: true,
        durationDays: true,
        freezeLimitDays: true,
        freezeAvailable: true,
        transferAvailable: true,
      },
    },
  } as const;

  if (idempotencyKey) {
    const existingByKey = await prisma.membership.findUnique({
      where: {
        organizationId_idempotencyKey: {
          organizationId: caller.organizationId,
          idempotencyKey,
        },
      },
      include: includeSpec,
    });
    if (existingByKey) {
      const prev = existingByKey.renewedFromId
        ? await prisma.membership.findFirst({
            where: { id: existingByKey.renewedFromId, organizationId: caller.organizationId },
            include: includeSpec,
          })
        : null;
      return {
        idempotentReplay: true,
        previousMembership: prev ? serializeMembership(prev, org.timezone) : null,
        newMembership: serializeMembership(existingByKey, org.timezone),
      };
    }
  }

  try {
    const outcome = await prisma.$transaction(
      async (tx) => {
        // Acquire transaction-scoped advisory lock to serialize concurrent renewals safely across schemas
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${sourceMembershipId}))`;

        if (idempotencyKey) {
          const replayInsideTx = await tx.membership.findUnique({
            where: {
              organizationId_idempotencyKey: {
                organizationId: caller.organizationId,
                idempotencyKey,
              },
            },
            include: includeSpec,
          });
          if (replayInsideTx) {
            const prevTx = replayInsideTx.renewedFromId
              ? await tx.membership.findFirst({
                  where: { id: replayInsideTx.renewedFromId, organizationId: caller.organizationId },
                  include: includeSpec,
                })
              : null;
            return {
              idempotentReplay: true,
              previous: prevTx,
              created: replayInsideTx,
            };
          }
        }

        const source = await tx.membership.findFirst({
          where: { id: sourceMembershipId, organizationId: caller.organizationId },
          include: includeSpec,
        });
        if (!source) {
          throw new AppError("Membership not found in your organization", 404);
        }

        if (!caller.allBranchesAccess && !caller.branchIds.includes(source.branchId)) {
          throw new AppError("Forbidden: you do not have access to this branch", 403);
        }

        if (source.status === "CANCELLED") {
          throw new AppError("Cannot renew a cancelled membership", 400);
        }

        // Prevent duplicate renewal of the same membership record
        const existingRenewal = await tx.membership.findFirst({
          where: {
            organizationId: caller.organizationId,
            renewedFromId: source.id,
            status: { not: "CANCELLED" },
          },
          select: { id: true },
        });
        if (existingRenewal) {
          throw new AppError(
            "This membership has already been renewed; duplicate renewals are prevented",
            409
          );
        }

        const targetPlanId = input.membershipPlanId ?? source.membershipPlanId;
        const targetPlan = await tx.membershipPlan.findFirst({
          where: {
            id: targetPlanId,
            organizationId: caller.organizationId,
            deletedAt: null,
          },
        });
        if (!targetPlan) {
          throw new AppError("Target membership plan not found in your organization", 404);
        }
        if (!targetPlan.isActive) {
          throw new AppError("Target membership plan is inactive", 400);
        }
        if (!isPlanAvailableAtBranch(targetPlan, source.branchId)) {
          throw new AppError("Target membership plan is not available at this branch", 400);
        }

        const pricing = computePlanPricing({
          basePriceInr: Number(targetPlan.priceInr),
          registrationFeeInr: 0, // Renewals do not re-charge initial setup/registration fees
          discountInr: input.discountInr ?? Number(targetPlan.defaultDiscountInr),
          gstPct: Number(targetPlan.gstPct),
        });

        const now = new Date();
        const todayParts = getZonedDateParts(now, org.timezone);
        const todayStart = zonedStartOfDayUtc(
          todayParts.year,
          todayParts.month,
          todayParts.day,
          org.timezone
        );

        let renewalStart: Date;
        if (input.startDate) {
          const p = getZonedDateParts(new Date(input.startDate), org.timezone);
          renewalStart = zonedStartOfDayUtc(p.year, p.month, p.day, org.timezone);
        } else if (source.endDate > todayStart) {
          // Early renewal starts smoothly at the end of current membership period
          const p = getZonedDateParts(source.endDate, org.timezone);
          renewalStart = zonedStartOfDayUtc(p.year, p.month, p.day, org.timezone);
        } else {
          // Renewal after expiry starts today in organization timezone
          renewalStart = todayStart;
        }

        const renewalEnd = calculateExpiryDateInZone({
          startDate: renewalStart,
          durationValue: targetPlan.durationValue,
          durationUnit: targetPlan.durationUnit,
          customDurationDays: input.customDurationDays,
          timeZone: org.timezone,
        });

        // If the previous membership has already elapsed, transition its status without mutating its historical dates/amounts
        let previousSnapshot = source;
        if (source.endDate < todayStart && source.status === "ACTIVE") {
          previousSnapshot = await tx.membership.update({
            where: { id: source.id },
            data: { status: "EXPIRED" },
            include: includeSpec,
          });
        }

        const newStatus = resolveInitialMembershipStatus(
          input.paymentStatus,
          org.allowPendingPaymentActivation
        );

        const renewed = await tx.membership.create({
          data: {
            organizationId: caller.organizationId,
            branchId: source.branchId,
            memberId: source.memberId,
            membershipPlanId: targetPlan.id,
            startDate: renewalStart,
            endDate: renewalEnd,
            basePriceInr: pricing.basePriceInr,
            registrationFeeInr: pricing.registrationFeeInr,
            discountInr: pricing.discountInr,
            taxAmountInr: pricing.taxAmountInr,
            finalAmountInr: pricing.finalAmountInr,
            paymentStatus: input.paymentStatus,
            paymentReference: input.paymentReference ?? null,
            renewedFromId: source.id,
            idempotencyKey: idempotencyKey ?? null,
            createdByUserId: caller.userId,
            notes: input.notes ?? null,
            status: newStatus,
          },
          include: includeSpec,
        });

        if (newStatus === "ACTIVE") {
          await tx.member.update({
            where: { id: source.memberId },
            data: { status: MemberStatus.ACTIVE },
          });
        }

        await tx.memberActivity.create({
          data: {
            organizationId: caller.organizationId,
            branchId: source.branchId,
            memberId: source.memberId,
            actorUserId: caller.userId,
            type: "MEMBERSHIP_RENEWED",
            title: `Renewed membership (${targetPlan.name})`,
            description: `Renewed from ${source.id}. New validity: ${renewalStart.toISOString().slice(0, 10)} to ${renewalEnd.toISOString().slice(0, 10)}, Total ₹${pricing.finalAmountInr}`,
            metadata: {
              previousMembershipId: source.id,
              newMembershipId: renewed.id,
              planId: targetPlan.id,
            },
          },
        });

        return {
          idempotentReplay: false,
          previous: previousSnapshot,
          created: renewed,
        };
      },
      { timeout: 20000, maxWait: 10000 }
    );

    if (!outcome.idempotentReplay) {
      await recordAuditLog({
        organizationId: caller.organizationId,
        actorUserId: caller.userId,
        action: "MEMBERSHIP_RENEWED",
        targetType: "Membership",
        targetId: outcome.created.id,
        metadata: {
          previousMembershipId: sourceMembershipId,
          memberId: outcome.created.memberId,
          finalAmountInr: Number(outcome.created.finalAmountInr),
        },
        ipAddress,
      });

      await cancelPendingMembershipReminders({
        organizationId: caller.organizationId,
        memberId: outcome.created.memberId,
        previousMembershipId: sourceMembershipId,
      }).catch(() => undefined);
    }

    invalidateOrgAnalyticsCache(caller.organizationId);

    return {
      idempotentReplay: outcome.idempotentReplay,
      previousMembership: outcome.previous
        ? serializeMembership(outcome.previous, org.timezone)
        : null,
      newMembership: serializeMembership(outcome.created, org.timezone),
    };
  } catch (err) {
    if (
      idempotencyKey &&
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      const replay = await prisma.membership.findUnique({
        where: {
          organizationId_idempotencyKey: {
            organizationId: caller.organizationId,
            idempotencyKey,
          },
        },
        include: includeSpec,
      });
      if (replay) {
        const prev = replay.renewedFromId
          ? await prisma.membership.findFirst({
              where: { id: replay.renewedFromId, organizationId: caller.organizationId },
              include: includeSpec,
            })
          : null;
        return {
          idempotentReplay: true,
          previousMembership: prev ? serializeMembership(prev, org.timezone) : null,
          newMembership: serializeMembership(replay, org.timezone),
        };
      }
    }
    throw err;
  }
}

export async function freezeMembership(
  caller: AuthenticatedContext,
  membershipId: string,
  input: FreezeMembershipInput,
  ipAddress?: string
) {
  const org = await prisma.organization.findFirst({
    where: { id: caller.organizationId },
    select: { timezone: true },
  });
  const tz = org?.timezone ?? "Asia/Kolkata";

  const startParts = getZonedDateParts(new Date(input.startDate), tz);
  const endParts = getZonedDateParts(new Date(input.endDate), tz);
  const startDate = zonedStartOfDayUtc(startParts.year, startParts.month, startParts.day, tz);
  const endDate = zonedStartOfDayUtc(endParts.year, endParts.month, endParts.day, tz);

  const freezeDays = getDaysUntilInZone(endDate, startDate, tz);
  if (freezeDays <= 0) {
    throw new AppError("Freeze endDate must be after startDate by at least 1 day", 400);
  }

  const result = await prisma.$transaction(
    async (tx) => {
      const ms = await tx.membership.findFirst({
        where: { id: membershipId, organizationId: caller.organizationId },
        include: { membershipPlan: true },
      });
      if (!ms) {
        throw new AppError("Membership not found in your organization", 404);
      }
      if (!caller.allBranchesAccess && !caller.branchIds.includes(ms.branchId)) {
        throw new AppError("Forbidden: you do not have access to this branch", 403);
      }
      if (ms.status !== "ACTIVE") {
        throw new AppError(`Only ACTIVE memberships can be frozen (current status: ${ms.status})`, 400);
      }
      if (!ms.membershipPlan.freezeAvailable) {
        throw new AppError("This membership plan does not allow freezing", 400);
      }

      const remainingFreezeDays = ms.membershipPlan.freezeLimitDays - ms.freezeDaysUsed;
      if (freezeDays > remainingFreezeDays) {
        throw new AppError(
          `Requested freeze (${freezeDays} days) exceeds remaining plan freeze allowance (${Math.max(0, remainingFreezeDays)} days)`,
          400
        );
      }

      const previousEndDate = ms.endDate;
      const revisedEndDate = addCalendarDaysInZone(previousEndDate, freezeDays, tz);

      const freezeRecord = await tx.membershipFreeze.create({
        data: {
          organizationId: caller.organizationId,
          membershipId: ms.id,
          memberId: ms.memberId,
          startDate,
          endDate,
          freezeDays,
          reason: input.reason,
          previousEndDate,
          revisedEndDate,
          status: FreezeStatus.ACTIVE,
          createdByUserId: caller.userId,
        },
      });

      const updatedMembership = await tx.membership.update({
        where: { id: ms.id },
        data: {
          status: MembershipStatus.FROZEN,
          frozenUntil: endDate,
          freezeDaysUsed: ms.freezeDaysUsed + freezeDays,
          endDate: revisedEndDate,
        },
        include: {
          member: { select: { id: true, memberCode: true, fullName: true, phone: true, email: true, status: true } },
          branch: { select: { id: true, code: true, name: true } },
          membershipPlan: {
            select: {
              id: true,
              code: true,
              name: true,
              durationValue: true,
              durationUnit: true,
              durationDays: true,
              freezeLimitDays: true,
              freezeAvailable: true,
              transferAvailable: true,
            },
          },
        },
      });

      await tx.member.update({
        where: { id: ms.memberId },
        data: { status: MemberStatus.FROZEN },
      });

      await tx.memberActivity.create({
        data: {
          organizationId: caller.organizationId,
          branchId: ms.branchId,
          memberId: ms.memberId,
          actorUserId: caller.userId,
          type: "MEMBERSHIP_FROZEN",
          title: `Membership frozen for ${freezeDays} days`,
          description: `Reason: ${input.reason}. Expiry extended from ${previousEndDate.toISOString().slice(0, 10)} to ${revisedEndDate.toISOString().slice(0, 10)}.`,
          metadata: { freezeId: freezeRecord.id, freezeDays, previousEndDate, revisedEndDate },
        },
      });

      return { freezeRecord, updatedMembership };
    },
    { timeout: 20000, maxWait: 10000 }
  );

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "MEMBERSHIP_FROZEN",
    targetType: "Membership",
    targetId: membershipId,
    metadata: { freezeId: result.freezeRecord.id, freezeDays },
    ipAddress,
  });

  return {
    freeze: result.freezeRecord,
    membership: serializeMembership(result.updatedMembership, tz),
  };
}

export async function resumeMembership(
  caller: AuthenticatedContext,
  membershipId: string,
  input: ResumeMembershipInput,
  ipAddress?: string
) {
  const org = await prisma.organization.findFirst({
    where: { id: caller.organizationId },
    select: { timezone: true },
  });
  const tz = org?.timezone ?? "Asia/Kolkata";
  const resumeRaw = input.resumeDate ? new Date(input.resumeDate) : new Date();
  const resumeParts = getZonedDateParts(resumeRaw, tz);
  const resumeDate = zonedStartOfDayUtc(resumeParts.year, resumeParts.month, resumeParts.day, tz);

  const result = await prisma.$transaction(
    async (tx) => {
      const ms = await tx.membership.findFirst({
        where: { id: membershipId, organizationId: caller.organizationId },
      });
      if (!ms) {
        throw new AppError("Membership not found in your organization", 404);
      }
      if (!caller.allBranchesAccess && !caller.branchIds.includes(ms.branchId)) {
        throw new AppError("Forbidden: you do not have access to this branch", 403);
      }
      if (ms.status !== "FROZEN") {
        throw new AppError("Only FROZEN memberships can be resumed", 400);
      }

      const activeFreeze = await tx.membershipFreeze.findFirst({
        where: {
          organizationId: caller.organizationId,
          membershipId: ms.id,
          status: FreezeStatus.ACTIVE,
        },
        orderBy: { createdAt: "desc" },
      });

      let revisedEndDate = ms.endDate;
      let nextFreezeDaysUsed = ms.freezeDaysUsed;
      let actualDaysUsed = 0;

      if (activeFreeze) {
        const elapsed = Math.max(0, getDaysUntilInZone(resumeDate, activeFreeze.startDate, tz));
        actualDaysUsed = Math.min(activeFreeze.freezeDays, elapsed);
        const unusedDays = Math.max(0, activeFreeze.freezeDays - actualDaysUsed);

        if (unusedDays > 0) {
          revisedEndDate = addCalendarDaysInZone(activeFreeze.previousEndDate, actualDaysUsed, tz);
          nextFreezeDaysUsed = Math.max(0, ms.freezeDaysUsed - unusedDays);
        }

        await tx.membershipFreeze.update({
          where: { id: activeFreeze.id },
          data: {
            status: FreezeStatus.RESUMED,
            resumedAt: resumeDate,
            resumedByUserId: caller.userId,
            revisedEndDate,
          },
        });
      }

      const updatedMembership = await tx.membership.update({
        where: { id: ms.id },
        data: {
          status: MembershipStatus.ACTIVE,
          frozenUntil: null,
          freezeDaysUsed: nextFreezeDaysUsed,
          endDate: revisedEndDate,
        },
        include: {
          member: { select: { id: true, memberCode: true, fullName: true, phone: true, email: true, status: true } },
          branch: { select: { id: true, code: true, name: true } },
          membershipPlan: {
            select: {
              id: true,
              code: true,
              name: true,
              durationValue: true,
              durationUnit: true,
              durationDays: true,
              freezeLimitDays: true,
              freezeAvailable: true,
              transferAvailable: true,
            },
          },
        },
      });

      await tx.member.update({
        where: { id: ms.memberId },
        data: { status: MemberStatus.ACTIVE },
      });

      await tx.memberActivity.create({
        data: {
          organizationId: caller.organizationId,
          branchId: ms.branchId,
          memberId: ms.memberId,
          actorUserId: caller.userId,
          type: "MEMBERSHIP_RESUMED",
          title: "Membership resumed",
          description: input.reason
            ? `Resumed early (${actualDaysUsed} freeze days used). Reason: ${input.reason}`
            : `Membership resumed (${actualDaysUsed} freeze days used). Revised expiry: ${revisedEndDate.toISOString().slice(0, 10)}.`,
          metadata: { freezeId: activeFreeze?.id ?? null, actualDaysUsed, revisedEndDate },
        },
      });

      return updatedMembership;
    },
    { timeout: 20000, maxWait: 10000 }
  );

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "MEMBERSHIP_RESUMED",
    targetType: "Membership",
    targetId: membershipId,
    ipAddress,
  });

  return serializeMembership(result, tz);
}

export async function getFreezeHistory(caller: AuthenticatedContext, membershipId: string) {
  const ms = await prisma.membership.findFirst({
    where: { id: membershipId, organizationId: caller.organizationId },
    select: { id: true, branchId: true, memberId: true },
  });
  if (!ms) {
    throw new AppError("Membership not found in your organization", 404);
  }
  if (!caller.allBranchesAccess && !caller.branchIds.includes(ms.branchId)) {
    throw new AppError("Forbidden: membership belongs to an unassigned branch", 403);
  }

  return prisma.membershipFreeze.findMany({
    where: { organizationId: caller.organizationId, membershipId: ms.id },
    orderBy: { createdAt: "desc" },
  });
}

export async function transferMembership(
  caller: AuthenticatedContext,
  membershipId: string,
  input: TransferMembershipInput,
  ipAddress?: string
) {
  const org = await prisma.organization.findFirst({
    where: { id: caller.organizationId },
    select: { timezone: true },
  });
  const tz = org?.timezone ?? "Asia/Kolkata";

  const result = await prisma.$transaction(
    async (tx) => {
      const ms = await tx.membership.findFirst({
        where: { id: membershipId, organizationId: caller.organizationId },
        include: { membershipPlan: true },
      });
      if (!ms) {
        throw new AppError("Membership not found in your organization", 404);
      }

      if (!caller.allBranchesAccess && !caller.branchIds.includes(ms.branchId)) {
        throw new AppError("Forbidden: you do not have access to the source branch", 403);
      }

      if (ms.status !== "ACTIVE" && ms.status !== "FROZEN") {
        throw new AppError(
          `Only ACTIVE or FROZEN memberships can be transferred (current status: ${ms.status})`,
          400
        );
      }

      if (!ms.membershipPlan.transferAvailable) {
        throw new AppError("This membership plan does not permit branch transfers", 400);
      }

      if (ms.branchId === input.destinationBranchId) {
        throw new AppError("Destination branch must be different from current branch", 400);
      }

      const destinationBranch = await tx.branch.findFirst({
        where: {
          id: input.destinationBranchId,
          organizationId: caller.organizationId,
          deletedAt: null,
        },
        select: { id: true, name: true, code: true, status: true },
      });
      if (!destinationBranch) {
        throw new AppError("Destination branch not found in your organization", 404);
      }

      if (!isPlanAvailableAtBranch(ms.membershipPlan, destinationBranch.id)) {
        throw new AppError(
          `Plan '${ms.membershipPlan.name}' is not available at destination branch '${destinationBranch.name}'`,
          400
        );
      }

      const transferDate = input.transferDate ? new Date(input.transferDate) : new Date();
      const sourceBranch = await tx.branch.findFirst({
        where: { id: ms.branchId },
        select: { name: true, code: true },
      });

      const transfer = await tx.membershipTransfer.create({
        data: {
          organizationId: caller.organizationId,
          membershipId: ms.id,
          memberId: ms.memberId,
          fromBranchId: ms.branchId,
          toBranchId: destinationBranch.id,
          transferDate,
          reason: input.reason,
          initiatedByUserId: caller.userId,
        },
        include: {
          fromBranch: { select: { id: true, name: true, code: true } },
          toBranch: { select: { id: true, name: true, code: true } },
        },
      });

      const updatedMembership = await tx.membership.update({
        where: { id: ms.id },
        data: { branchId: destinationBranch.id },
        include: {
          member: { select: { id: true, memberCode: true, fullName: true, phone: true, email: true, status: true } },
          branch: { select: { id: true, code: true, name: true } },
          membershipPlan: {
            select: {
              id: true,
              code: true,
              name: true,
              durationValue: true,
              durationUnit: true,
              durationDays: true,
              freezeLimitDays: true,
              freezeAvailable: true,
              transferAvailable: true,
            },
          },
        },
      });

      await tx.member.update({
        where: { id: ms.memberId },
        data: { branchId: destinationBranch.id },
      });

      await tx.memberActivity.create({
        data: {
          organizationId: caller.organizationId,
          branchId: destinationBranch.id,
          memberId: ms.memberId,
          actorUserId: caller.userId,
          type: "MEMBERSHIP_TRANSFERRED",
          title: `Transferred to ${destinationBranch.name}`,
          description: `Transferred from ${sourceBranch?.name ?? ms.branchId} to ${destinationBranch.name}. Reason: ${input.reason}`,
          metadata: {
            transferId: transfer.id,
            fromBranchId: ms.branchId,
            toBranchId: destinationBranch.id,
          },
        },
      });

      return { transfer, updatedMembership };
    },
    { timeout: 20000, maxWait: 10000 }
  );

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "MEMBERSHIP_TRANSFERRED",
    targetType: "Membership",
    targetId: membershipId,
    metadata: {
      transferId: result.transfer.id,
      fromBranchId: result.transfer.fromBranchId,
      toBranchId: result.transfer.toBranchId,
    },
    ipAddress,
  });

  return {
    transfer: result.transfer,
    membership: serializeMembership(result.updatedMembership, tz),
  };
}
