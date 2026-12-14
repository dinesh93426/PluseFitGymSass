import { Prisma } from "@prisma/client";
import { prisma } from "../../config/database";
import { recordAuditLog } from "../../services/audit.service";
import { AuthenticatedContext } from "../../middleware/tenantContext";
import { AppError } from "../../utils/apiResponse";
import { computePlanDurationDays, computePlanPricing } from "../memberships/membership.utils";
import {
  CreateMembershipPlanInput,
  ListMembershipPlansQuery,
  UpdateMembershipPlanInput,
} from "./membership-plans.validation";

function generatePlanCode(name: string): string {
  const prefix = name
    .replace(/[^a-zA-Z0-9]/g, "")
    .slice(0, 4)
    .toUpperCase()
    .padEnd(3, "P");
  const suffix = Math.floor(100 + Math.random() * 900);
  return `${prefix}-${suffix}`;
}

async function validatePlanBranches(organizationId: string, branchIds: string[]) {
  if (branchIds.length === 0) return;
  const count = await prisma.branch.count({
    where: {
      id: { in: branchIds },
      organizationId,
      deletedAt: null,
    },
  });
  if (count !== branchIds.length) {
    throw new AppError("One or more allowedBranchIds do not belong to your organization", 403);
  }
}

export function serializeMembershipPlan(
  plan: Prisma.MembershipPlanGetPayload<{
    include: { _count: { select: { memberships: true } } };
  }> | Prisma.MembershipPlanGetPayload<object>
) {
  const activeCount =
    "_count" in plan && plan._count ? plan._count.memberships : undefined;
  return {
    id: plan.id,
    organizationId: plan.organizationId,
    code: plan.code,
    name: plan.name,
    description: plan.description,
    category: plan.category,
    durationValue: plan.durationValue,
    durationUnit: plan.durationUnit,
    durationDays: plan.durationDays,
    basePriceInr: Number(plan.priceInr),
    priceInr: Number(plan.priceInr),
    registrationFeeInr: Number(plan.setupFeeInr),
    setupFeeInr: Number(plan.setupFeeInr),
    defaultDiscountInr: Number(plan.defaultDiscountInr),
    taxPct: Number(plan.gstPct),
    gstPct: Number(plan.gstPct),
    finalPriceInr: Number(plan.finalPriceInr),
    allowedBranchIds: plan.allowedBranchIds,
    accessScope: plan.accessScope,
    maxAttendancePerDay: plan.maxAttendancePerDay,
    personalTrainingAccess: plan.personalTrainingAccess,
    ptSessionsIncluded: plan.ptSessionsIncluded,
    groupClassAccess: plan.groupClassAccess,
    lockerAccess: plan.lockerAccess,
    freezeAvailable: plan.freezeAvailable,
    freezeLimitDays: plan.freezeLimitDays,
    transferAvailable: plan.transferAvailable,
    isActive: plan.isActive,
    ...(activeCount !== undefined ? { membershipCount: activeCount } : {}),
    createdAt: plan.createdAt,
    updatedAt: plan.updatedAt,
  };
}

export async function createMembershipPlan(
  caller: AuthenticatedContext,
  input: CreateMembershipPlanInput,
  ipAddress?: string
) {
  await validatePlanBranches(caller.organizationId, input.allowedBranchIds);

  const durationUnit = input.durationUnit ?? (input.durationDays && !input.durationValue ? "DAYS" : "MONTHS");
  const durationValue = input.durationValue ?? input.durationDays ?? 1;
  const durationDays =
    input.durationDays ?? computePlanDurationDays(durationValue, durationUnit);

  const basePrice = input.basePriceInr ?? input.priceInr;
  if (basePrice === undefined) {
    throw new AppError("basePriceInr (or priceInr) is required", 400);
  }
  const registrationFee = input.registrationFeeInr ?? input.setupFeeInr ?? 0;
  const defaultDiscount = input.discountInr ?? input.defaultDiscountInr ?? 0;
  const gstPct = input.taxPct ?? input.gstPct ?? 18;

  const pricing = computePlanPricing({
    basePriceInr: basePrice,
    registrationFeeInr: registrationFee,
    discountInr: defaultDiscount,
    gstPct,
  });

  const code = input.code ?? generatePlanCode(input.name);
  const existingCode = await prisma.membershipPlan.findUnique({
    where: { organizationId_code: { organizationId: caller.organizationId, code } },
    select: { id: true },
  });
  if (existingCode) {
    throw new AppError(`Membership plan code '${code}' already exists in your organization`, 409);
  }

  const accessScope =
    input.allowedBranchIds.length > 0 && input.accessScope === "All Branches"
      ? "Single Branch"
      : input.accessScope;

  const plan = await prisma.membershipPlan.create({
    data: {
      organizationId: caller.organizationId,
      code,
      name: input.name,
      description: input.description ?? null,
      category: input.category,
      durationValue,
      durationUnit,
      durationDays,
      priceInr: pricing.basePriceInr,
      setupFeeInr: pricing.registrationFeeInr,
      defaultDiscountInr: pricing.discountInr,
      gstPct: pricing.gstPct,
      finalPriceInr: pricing.finalAmountInr,
      allowedBranchIds: input.allowedBranchIds,
      accessScope,
      maxAttendancePerDay: input.maxAttendancePerDay ?? null,
      personalTrainingAccess: input.personalTrainingAccess,
      ptSessionsIncluded: input.ptSessionsIncluded,
      groupClassAccess: input.groupClassAccess,
      lockerAccess: input.lockerAccess,
      freezeAvailable: input.freezeAvailable,
      freezeLimitDays: input.freezeAvailable ? input.freezeLimitDays : 0,
      transferAvailable: input.transferAvailable,
      isActive: input.isActive,
    },
    include: { _count: { select: { memberships: true } } },
  });

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "MEMBERSHIP_PLAN_CREATED",
    targetType: "MembershipPlan",
    targetId: plan.id,
    metadata: { code: plan.code, finalPriceInr: pricing.finalAmountInr },
    ipAddress,
  });

  return serializeMembershipPlan(plan);
}

export async function listMembershipPlans(
  caller: AuthenticatedContext,
  query: ListMembershipPlansQuery
) {
  const where: Prisma.MembershipPlanWhereInput = {
    organizationId: caller.organizationId,
    deletedAt: null,
    ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
    ...(query.category ? { category: { equals: query.category, mode: "insensitive" } } : {}),
    ...(query.durationUnit ? { durationUnit: query.durationUnit } : {}),
    ...(query.q
      ? {
          OR: [
            { name: { contains: query.q, mode: "insensitive" } },
            { code: { contains: query.q, mode: "insensitive" } },
            { category: { contains: query.q, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  if (query.branchId) {
    where.OR = [
      ...(where.OR ? where.OR : []),
    ];
    where.AND = [
      {
        OR: [
          { allowedBranchIds: { isEmpty: true } },
          { allowedBranchIds: { has: query.branchId } },
        ],
      },
    ];
    if (!caller.allBranchesAccess && !caller.branchIds.includes(query.branchId)) {
      throw new AppError("Forbidden: you do not have access to this branch", 403);
    }
  } else if (!caller.allBranchesAccess && caller.branchIds.length > 0) {
    where.AND = [
      {
        OR: [
          { allowedBranchIds: { isEmpty: true } },
          { allowedBranchIds: { hasSome: caller.branchIds } },
        ],
      },
    ];
  }

  const skip = (query.page - 1) * query.limit;

  const [total, items] = await Promise.all([
    prisma.membershipPlan.count({ where }),
    prisma.membershipPlan.findMany({
      where,
      include: { _count: { select: { memberships: true } } },
      orderBy: { [query.sortBy]: query.sortOrder },
      skip,
      take: query.limit,
    }),
  ]);

  return {
    items: items.map(serializeMembershipPlan),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function getMembershipPlanById(caller: AuthenticatedContext, planId: string) {
  const plan = await prisma.membershipPlan.findFirst({
    where: {
      id: planId,
      organizationId: caller.organizationId,
      deletedAt: null,
    },
    include: { _count: { select: { memberships: true } } },
  });

  if (!plan) {
    throw new AppError("Membership plan not found", 404);
  }

  return serializeMembershipPlan(plan);
}

export async function updateMembershipPlan(
  caller: AuthenticatedContext,
  planId: string,
  input: UpdateMembershipPlanInput,
  ipAddress?: string
) {
  const existing = await prisma.membershipPlan.findFirst({
    where: { id: planId, organizationId: caller.organizationId, deletedAt: null },
  });
  if (!existing) {
    throw new AppError("Membership plan not found", 404);
  }

  if (input.code && input.code !== existing.code) {
    const duplicateCode = await prisma.membershipPlan.findUnique({
      where: {
        organizationId_code: {
          organizationId: caller.organizationId,
          code: input.code,
        },
      },
      select: { id: true },
    });
    if (duplicateCode) {
      throw new AppError(`Membership plan code '${input.code}' already exists in your organization`, 409);
    }
  }

  if (input.allowedBranchIds) {
    await validatePlanBranches(caller.organizationId, input.allowedBranchIds);
  }

  const durationUnit = input.durationUnit ?? existing.durationUnit;
  const durationValue = input.durationValue ?? existing.durationValue;
  const durationDays =
    input.durationDays ??
    (input.durationValue !== undefined || input.durationUnit !== undefined
      ? computePlanDurationDays(durationValue, durationUnit)
      : existing.durationDays);

  const basePrice = input.basePriceInr ?? input.priceInr ?? Number(existing.priceInr);
  const registrationFee =
    input.registrationFeeInr ?? input.setupFeeInr ?? Number(existing.setupFeeInr);
  const defaultDiscount =
    input.discountInr ?? input.defaultDiscountInr ?? Number(existing.defaultDiscountInr);
  const gstPct = input.taxPct ?? input.gstPct ?? Number(existing.gstPct);

  const pricing = computePlanPricing({
    basePriceInr: basePrice,
    registrationFeeInr: registrationFee,
    discountInr: defaultDiscount,
    gstPct,
  });

  const freezeAvailable = input.freezeAvailable ?? existing.freezeAvailable;
  const freezeLimitDays = freezeAvailable
    ? (input.freezeLimitDays ?? existing.freezeLimitDays)
    : 0;

  const updated = await prisma.membershipPlan.update({
    where: { id: existing.id },
    data: {
      ...(input.code !== undefined ? { code: input.code } : {}),
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.category !== undefined ? { category: input.category } : {}),
      durationValue,
      durationUnit,
      durationDays,
      priceInr: pricing.basePriceInr,
      setupFeeInr: pricing.registrationFeeInr,
      defaultDiscountInr: pricing.discountInr,
      gstPct: pricing.gstPct,
      finalPriceInr: pricing.finalAmountInr,
      ...(input.allowedBranchIds !== undefined ? { allowedBranchIds: input.allowedBranchIds } : {}),
      ...(input.accessScope !== undefined ? { accessScope: input.accessScope } : {}),
      ...(input.maxAttendancePerDay !== undefined
        ? { maxAttendancePerDay: input.maxAttendancePerDay }
        : {}),
      ...(input.personalTrainingAccess !== undefined
        ? { personalTrainingAccess: input.personalTrainingAccess }
        : {}),
      ...(input.ptSessionsIncluded !== undefined
        ? { ptSessionsIncluded: input.ptSessionsIncluded }
        : {}),
      ...(input.groupClassAccess !== undefined ? { groupClassAccess: input.groupClassAccess } : {}),
      ...(input.lockerAccess !== undefined ? { lockerAccess: input.lockerAccess } : {}),
      freezeAvailable,
      freezeLimitDays,
      ...(input.transferAvailable !== undefined
        ? { transferAvailable: input.transferAvailable }
        : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    },
    include: { _count: { select: { memberships: true } } },
  });

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "MEMBERSHIP_PLAN_UPDATED",
    targetType: "MembershipPlan",
    targetId: existing.id,
    metadata: { updatedFields: Object.keys(input), finalPriceInr: pricing.finalAmountInr },
    ipAddress,
  });

  return serializeMembershipPlan(updated);
}

export async function deleteMembershipPlan(
  caller: AuthenticatedContext,
  planId: string,
  ipAddress?: string
) {
  const existing = await prisma.membershipPlan.findFirst({
    where: { id: planId, organizationId: caller.organizationId, deletedAt: null },
    include: { _count: { select: { memberships: true } } },
  });
  if (!existing) {
    throw new AppError("Membership plan not found", 404);
  }

  if (existing._count.memberships > 0) {
    throw new AppError(
      "Cannot delete a membership plan that has existing memberships; deactivate it via PATCH instead",
      409
    );
  }

  await prisma.membershipPlan.update({
    where: { id: existing.id },
    data: { deletedAt: new Date(), isActive: false },
  });

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "MEMBERSHIP_PLAN_DELETED",
    targetType: "MembershipPlan",
    targetId: existing.id,
    ipAddress,
  });
}
