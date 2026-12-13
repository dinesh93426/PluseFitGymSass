import {
  FollowUpStatus,
  LeadStage,
  MemberStatus,
  MembershipStatus,
  Prisma,
  TrialStatus,
} from "@prisma/client";
import { prisma } from "../../config/database";
import { AuthenticatedContext } from "../../middleware/tenantContext";
import { recordAuditLog } from "../../services/audit.service";
import { AppError } from "../../utils/apiResponse";
import { safeEmitAutomationEvent } from "../automations/automations.service";
import { generateNextDocumentNumber } from "../billing/sequence.service";
import {
  assertNoDuplicateActiveMember,
  canViewSensitiveMemberData,
  generateNextMemberCode,
  serializeMember,
  splitFullName,
} from "../members/members.utils";
import {
  calculateExpiryDateInZone,
  computePlanPricing,
  getZonedDateParts,
  zonedEndOfDayUtc,
  zonedStartOfDayUtc,
} from "../memberships/membership.utils";
import { SYSTEM_ROLE_SLUGS } from "../rbac/permissions";
import { parseCsvToRecords, serializeToCsv } from "./crm.csv";
import { recomputeAndPersistLeadScoreTx } from "./crm.scoring";
import {
  AssignLeadInput,
  CompleteFollowUpInput,
  CompleteTrialInput,
  ConvertLeadInput,
  CreateFollowUpInput,
  CreateLeadInput,
  createLeadSchema,
  CreateTrialInput,
  ImportLeadsInput,
  ListLeadsQuery,
  UpdateFollowUpInput,
  UpdateLeadInput,
  UpdateTrialInput,
} from "./crm.validation";

function hasOrgWideLeadAssignmentAccess(caller: AuthenticatedContext): boolean {
  return (
    caller.roles.includes(SYSTEM_ROLE_SLUGS.SUPER_ADMIN) ||
    caller.roles.includes(SYSTEM_ROLE_SLUGS.GYM_OWNER) ||
    caller.roles.includes(SYSTEM_ROLE_SLUGS.GYM_ADMIN) ||
    caller.permissions.includes("leads.assign")
  );
}

function serializeLead(
  l: Prisma.LeadGetPayload<object> & {
    branch?: { id: string; code: string; name: string };
    assignedStaff?: { id: string; fullName: string; email: string } | null;
    interestedPlan?: { id: string; code: string; name: string; finalPriceInr: Prisma.Decimal } | null;
  }
) {
  return {
    id: l.id,
    organizationId: l.organizationId,
    branchId: l.branchId,
    branch: l.branch,
    leadNumber: l.leadNumber,
    fullName: l.fullName,
    phone: l.phone,
    email: l.email,
    gender: l.gender,
    age: l.age,
    dateOfBirth: l.dateOfBirth,
    location: l.location,
    source: l.source,
    interestedPlanId: l.interestedPlanId,
    interestedPlan: l.interestedPlan
      ? {
          id: l.interestedPlan.id,
          code: l.interestedPlan.code,
          name: l.interestedPlan.name,
          finalPriceInr: Number(l.interestedPlan.finalPriceInr),
        }
      : undefined,
    interestPlan: l.interestPlan,
    fitnessGoal: l.fitnessGoal,
    budget: Number(l.estimatedValueInr),
    estimatedValueInr: Number(l.estimatedValueInr),
    status: l.stage,
    stage: l.stage,
    priority: l.priority,
    score: l.score,
    scoreCategory: l.scoreCategory,
    scoreReasons: l.scoreReasons,
    scoreUpdatedAt: l.scoreUpdatedAt,
    assignedStaffUserId: l.assignedStaffUserId,
    assignedStaff: l.assignedStaff,
    assignedStaffName: l.assignedStaffName,
    convertedMemberId: l.convertedMemberId,
    convertedAt: l.convertedAt,
    convertedByUserId: l.convertedByUserId,
    lastContactedAt: l.lastContactedAt,
    nextFollowUpAt: l.nextFollowUpAt,
    notes: l.notes,
    lostReason: l.lostReason,
    isArchived: l.isArchived,
    archivedAt: l.archivedAt,
    createdAt: l.createdAt,
    updatedAt: l.updatedAt,
  };
}

const LEAD_INCLUDE = {
  branch: { select: { id: true, code: true, name: true } },
  assignedStaff: { select: { id: true, fullName: true, email: true } },
  interestedPlan: { select: { id: true, code: true, name: true, finalPriceInr: true } },
} as const;

export async function getAuthorizedLeadOrThrow(
  caller: AuthenticatedContext,
  leadId: string,
  includeArchived = false
) {
  const lead = await prisma.lead.findFirst({
    where: {
      id: leadId,
      organizationId: caller.organizationId,
      deletedAt: null,
      ...(includeArchived ? {} : { isArchived: false }),
    },
    include: LEAD_INCLUDE,
  });

  if (!lead) throw new AppError("Lead not found", 404);
  if (!caller.allBranchesAccess && !caller.branchIds.includes(lead.branchId)) {
    throw new AppError("Forbidden: lead belongs to an unassigned branch", 403);
  }
  if (
    !hasOrgWideLeadAssignmentAccess(caller) &&
    lead.assignedStaffUserId &&
    lead.assignedStaffUserId !== caller.userId
  ) {
    throw new AppError("Forbidden: you can only access leads assigned to you or unassigned", 403);
  }

  return lead;
}

async function resolveVerifiedStaffForBranch(
  tx: Prisma.TransactionClient,
  organizationId: string,
  branchId: string,
  userId: string
) {
  const staff = await tx.user.findFirst({
    where: { id: userId, organizationId, deletedAt: null, status: "ACTIVE" },
    include: { userBranches: { select: { branchId: true } } },
  });
  if (!staff) {
    throw new AppError("Assigned staff user not found or inactive in your organization", 404);
  }
  const hasBranchAccess =
    staff.allBranchesAccess ||
    staff.branchId === branchId ||
    staff.userBranches.some((ub) => ub.branchId === branchId);
  if (!hasBranchAccess) {
    throw new AppError("Assigned staff member does not have access to this branch", 403);
  }
  return staff;
}

export async function createLead(
  caller: AuthenticatedContext,
  input: CreateLeadInput,
  ipAddress?: string
) {
  if (!caller.allBranchesAccess && !caller.branchIds.includes(input.branchId)) {
    throw new AppError("Forbidden: you do not have access to this branch", 403);
  }

  const branch = await prisma.branch.findFirst({
    where: { id: input.branchId, organizationId: caller.organizationId, deletedAt: null },
    select: { id: true, name: true },
  });
  if (!branch) throw new AppError("Branch not found in your organization", 404);

  let interestPlanName = input.interestPlan ?? null;
  if (input.interestedPlanId) {
    const plan = await prisma.membershipPlan.findFirst({
      where: { id: input.interestedPlanId, organizationId: caller.organizationId, deletedAt: null },
      select: { id: true, name: true },
    });
    if (!plan) throw new AppError("Interested membership plan not found in your organization", 404);
    if (!interestPlanName) interestPlanName = plan.name;
  }

  const stage = input.stage ?? input.status ?? LeadStage.NEW;
  const budgetValue = input.estimatedValueInr ?? input.budget ?? 0;

  const created = await prisma.$transaction(
    async (tx) => {
      // Prevent duplicate active lead by phone or email in the same org
      const duplicate = await tx.lead.findFirst({
        where: {
          organizationId: caller.organizationId,
          deletedAt: null,
          isArchived: false,
          stage: { notIn: ["CONVERTED", "LOST"] },
          OR: [
            { phone: input.phone },
            ...(input.email ? [{ email: { equals: input.email, mode: "insensitive" as const } }] : []),
          ],
        },
        select: { id: true, leadNumber: true },
      });
      if (duplicate) {
        throw new AppError(
          `An active lead (${duplicate.leadNumber ?? duplicate.id}) with this phone or email already exists`,
          409
        );
      }

      let assignedStaffName: string | null = null;
      if (input.assignedStaffUserId) {
        const staff = await resolveVerifiedStaffForBranch(
          tx,
          caller.organizationId,
          input.branchId,
          input.assignedStaffUserId
        );
        assignedStaffName = staff.fullName;
      }

      const leadNumber = await generateNextDocumentNumber(tx, {
        organizationId: caller.organizationId,
        prefix: "LED",
      });

      const lead = await tx.lead.create({
        data: {
          organizationId: caller.organizationId,
          branchId: input.branchId,
          leadNumber,
          fullName: input.fullName,
          phone: input.phone,
          email: input.email ?? null,
          gender: input.gender ?? null,
          age: input.age ?? null,
          dateOfBirth: input.dateOfBirth ? new Date(input.dateOfBirth) : null,
          location: input.location ?? null,
          source: input.source,
          interestedPlanId: input.interestedPlanId ?? null,
          interestPlan: interestPlanName,
          fitnessGoal: input.fitnessGoal ?? null,
          estimatedValueInr: budgetValue,
          stage,
          priority: input.priority,
          assignedStaffUserId: input.assignedStaffUserId ?? null,
          assignedStaffName,
          nextFollowUpAt: input.nextFollowUpAt ? new Date(input.nextFollowUpAt) : null,
          notes: input.notes ?? null,
          createdByUserId: caller.userId,
        },
      });

      await tx.leadActivity.create({
        data: {
          organizationId: caller.organizationId,
          leadId: lead.id,
          actorUserId: caller.userId,
          type: "LEAD_CREATED",
          description: `Lead ${lead.fullName} (${lead.leadNumber}) created from ${lead.source}`,
          metadata: { source: lead.source, priority: lead.priority },
        },
      });

      if (input.assignedStaffUserId && assignedStaffName) {
        await tx.leadAssignment.create({
          data: {
            organizationId: caller.organizationId,
            leadId: lead.id,
            newStaffUserId: input.assignedStaffUserId,
            assignedByUserId: caller.userId,
            reason: "Initial assignment on creation",
          },
        });
        await tx.leadActivity.create({
          data: {
            organizationId: caller.organizationId,
            leadId: lead.id,
            actorUserId: caller.userId,
            type: "LEAD_ASSIGNED",
            description: `Assigned to ${assignedStaffName}`,
            metadata: { assignedStaffUserId: input.assignedStaffUserId },
          },
        });
      }

      await recomputeAndPersistLeadScoreTx(tx, lead.id, "LEAD_CREATED");

      await tx.notification.create({
        data: {
          organizationId: caller.organizationId,
          title: "New CRM Lead",
          description: `${lead.fullName} (${lead.source}) added at ${branch.name}`,
          type: "INFO",
          href: `/crm/${lead.id}`,
        },
      });

      return tx.lead.findUniqueOrThrow({
        where: { id: lead.id },
        include: LEAD_INCLUDE,
      });
    },
    { timeout: 30000, maxWait: 15000 }
  );

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "LEAD_CREATED",
    targetType: "Lead",
    targetId: created.id,
    metadata: { leadNumber: created.leadNumber, source: created.source },
    ipAddress,
  });

  await safeEmitAutomationEvent({
    organizationId: caller.organizationId,
    branchId: created.branchId,
    triggerEvent: "LEAD_CREATED",
    leadId: created.id,
    dedupKeySuffix: created.id,
  });

  return serializeLead(created);
}

export async function listOrSearchLeads(
  caller: AuthenticatedContext,
  query: ListLeadsQuery,
  extraScope?: { assignedToMe?: boolean; unassignedOnly?: boolean }
) {
  if (query.branchId && !caller.allBranchesAccess && !caller.branchIds.includes(query.branchId)) {
    throw new AppError("Forbidden: you do not have access to this branch", 403);
  }

  const stageFilter = query.stage ?? query.status;
  const andClauses: Prisma.LeadWhereInput[] = [
    { deletedAt: null },
    ...(query.includeArchived ? [] : [{ isArchived: false }]),
    query.branchId
      ? { branchId: query.branchId }
      : caller.allBranchesAccess
        ? {}
        : { branchId: { in: caller.branchIds } },
  ];

  if (extraScope?.assignedToMe) {
    andClauses.push({ assignedStaffUserId: caller.userId });
  } else if (extraScope?.unassignedOnly) {
    andClauses.push({
      assignedStaffUserId: null,
      stage: { notIn: ["CONVERTED", "LOST"] },
    });
  } else if (!hasOrgWideLeadAssignmentAccess(caller)) {
    andClauses.push({
      OR: [{ assignedStaffUserId: caller.userId }, { assignedStaffUserId: null }],
    });
  } else if (query.assignedStaffUserId) {
    andClauses.push({ assignedStaffUserId: query.assignedStaffUserId });
  }

  if (stageFilter) andClauses.push({ stage: stageFilter });
  if (query.source) andClauses.push({ source: query.source });
  if (query.priority) andClauses.push({ priority: query.priority });
  if (query.scoreCategory) andClauses.push({ scoreCategory: query.scoreCategory });

  if (query.dateFrom || query.dateTo) {
    andClauses.push({
      createdAt: {
        ...(query.dateFrom ? { gte: new Date(query.dateFrom) } : {}),
        ...(query.dateTo ? { lte: new Date(query.dateTo) } : {}),
      },
    });
  }

  if (query.q) {
    andClauses.push({
      OR: [
        { fullName: { contains: query.q, mode: "insensitive" } },
        { phone: { contains: query.q, mode: "insensitive" } },
        { email: { contains: query.q, mode: "insensitive" } },
        { leadNumber: { contains: query.q, mode: "insensitive" } },
        { interestPlan: { contains: query.q, mode: "insensitive" } },
      ],
    });
  }

  const where: Prisma.LeadWhereInput = {
    organizationId: caller.organizationId,
    AND: andClauses,
  };
  const skip = (query.page - 1) * query.limit;

  const [total, items] = await Promise.all([
    prisma.lead.count({ where }),
    prisma.lead.findMany({
      where,
      include: LEAD_INCLUDE,
      orderBy: { [query.sortBy]: query.sortOrder },
      skip,
      take: query.limit,
    }),
  ]);

  return {
    items: items.map(serializeLead),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function getLeadById(caller: AuthenticatedContext, leadId: string) {
  const lead = await getAuthorizedLeadOrThrow(caller, leadId, true);
  return serializeLead(lead);
}

export async function updateLead(
  caller: AuthenticatedContext,
  leadId: string,
  input: UpdateLeadInput,
  ipAddress?: string
) {
  const existing = await getAuthorizedLeadOrThrow(caller, leadId);

  if (input.branchId && !caller.allBranchesAccess && !caller.branchIds.includes(input.branchId)) {
    throw new AppError("Forbidden: you do not have access to target branch", 403);
  }
  if (input.branchId) {
    const b = await prisma.branch.findFirst({
      where: { id: input.branchId, organizationId: caller.organizationId, deletedAt: null },
      select: { id: true },
    });
    if (!b) throw new AppError("Target branch not found in your organization", 404);
  }

  let interestPlanName = input.interestPlan;
  if (input.interestedPlanId) {
    const plan = await prisma.membershipPlan.findFirst({
      where: { id: input.interestedPlanId, organizationId: caller.organizationId, deletedAt: null },
      select: { id: true, name: true },
    });
    if (!plan) throw new AppError("Membership plan not found in your organization", 404);
    if (interestPlanName === undefined) interestPlanName = plan.name;
  }

  const nextStage = input.stage ?? input.status;
  if (existing.stage === "CONVERTED" && nextStage && nextStage !== "CONVERTED") {
    throw new AppError("Converted leads cannot transition back to an open pipeline stage", 409);
  }
  if (nextStage === "CONVERTED" && !existing.convertedMemberId) {
    throw new AppError("Use POST /leads/:id/convert to convert a lead into a member", 400);
  }

  const nextBudget = input.estimatedValueInr ?? input.budget;

  const updated = await prisma.$transaction(
    async (tx) => {
      const saved = await tx.lead.update({
        where: { id: existing.id },
        data: {
          ...(input.branchId !== undefined ? { branchId: input.branchId } : {}),
          ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
          ...(input.phone !== undefined ? { phone: input.phone } : {}),
          ...(input.email !== undefined ? { email: input.email } : {}),
          ...(input.gender !== undefined ? { gender: input.gender } : {}),
          ...(input.age !== undefined ? { age: input.age } : {}),
          ...(input.dateOfBirth !== undefined
            ? { dateOfBirth: input.dateOfBirth ? new Date(input.dateOfBirth) : null }
            : {}),
          ...(input.location !== undefined ? { location: input.location } : {}),
          ...(input.source !== undefined ? { source: input.source } : {}),
          ...(input.interestedPlanId !== undefined
            ? { interestedPlanId: input.interestedPlanId }
            : {}),
          ...(interestPlanName !== undefined ? { interestPlan: interestPlanName } : {}),
          ...(input.fitnessGoal !== undefined ? { fitnessGoal: input.fitnessGoal } : {}),
          ...(nextBudget !== undefined ? { estimatedValueInr: nextBudget } : {}),
          ...(nextStage !== undefined ? { stage: nextStage } : {}),
          ...(input.priority !== undefined ? { priority: input.priority } : {}),
          ...(input.lostReason !== undefined ? { lostReason: input.lostReason } : {}),
          ...(input.nextFollowUpAt !== undefined
            ? { nextFollowUpAt: input.nextFollowUpAt ? new Date(input.nextFollowUpAt) : null }
            : {}),
          ...(input.notes !== undefined ? { notes: input.notes } : {}),
        },
      });

      if (nextStage && nextStage !== existing.stage) {
        await tx.leadActivity.create({
          data: {
            organizationId: caller.organizationId,
            leadId: existing.id,
            actorUserId: caller.userId,
            type: nextStage === "LOST" ? "LEAD_LOST" : "STATUS_CHANGED",
            description: `Status changed from ${existing.stage} to ${nextStage}${input.lostReason ? ` (${input.lostReason})` : ""}`,
            metadata: { from: existing.stage, to: nextStage },
          },
        });
      } else {
        await tx.leadActivity.create({
          data: {
            organizationId: caller.organizationId,
            leadId: existing.id,
            actorUserId: caller.userId,
            type: input.notes !== undefined && input.notes !== existing.notes ? "NOTE_ADDED" : "LEAD_UPDATED",
            description: `Updated lead fields: ${Object.keys(input).join(", ")}`,
            metadata: { updatedFields: Object.keys(input) },
          },
        });
      }

      await recomputeAndPersistLeadScoreTx(tx, saved.id, "LEAD_UPDATED");

      return tx.lead.findUniqueOrThrow({
        where: { id: saved.id },
        include: LEAD_INCLUDE,
      });
    },
    { timeout: 25000, maxWait: 10000 }
  );

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "LEAD_UPDATED",
    targetType: "Lead",
    targetId: updated.id,
    ipAddress,
  });

  return serializeLead(updated);
}

export async function archiveOrDeleteLead(
  caller: AuthenticatedContext,
  leadId: string,
  mode: "archive" | "delete",
  ipAddress?: string
) {
  const existing = await getAuthorizedLeadOrThrow(caller, leadId, true);

  const updated = await prisma.$transaction(
    async (tx) => {
      const saved = await tx.lead.update({
        where: { id: existing.id },
        data: {
          isArchived: true,
          archivedAt: existing.archivedAt ?? new Date(),
          archivedByUserId: caller.userId,
          ...(mode === "delete" ? { deletedAt: new Date() } : {}),
        },
        include: LEAD_INCLUDE,
      });

      await tx.leadActivity.create({
        data: {
          organizationId: caller.organizationId,
          leadId: existing.id,
          actorUserId: caller.userId,
          type: "LEAD_ARCHIVED",
          description: mode === "delete" ? "Lead soft-deleted" : "Lead archived",
        },
      });

      return saved;
    },
    { timeout: 25000, maxWait: 10000 }
  );

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: mode === "delete" ? "LEAD_SOFT_DELETED" : "LEAD_ARCHIVED",
    targetType: "Lead",
    targetId: existing.id,
    ipAddress,
  });

  return serializeLead(updated);
}

export async function assignLead(
  caller: AuthenticatedContext,
  leadId: string,
  input: AssignLeadInput,
  ipAddress?: string
) {
  const lead = await getAuthorizedLeadOrThrow(caller, leadId);

  const result = await prisma.$transaction(
    async (tx) => {
      const targetStaff = await resolveVerifiedStaffForBranch(
        tx,
        caller.organizationId,
        lead.branchId,
        input.assignedStaffUserId
      );

      const previousStaffId = lead.assignedStaffUserId;
      const isReassign = Boolean(previousStaffId && previousStaffId !== targetStaff.id);

      const assignment = await tx.leadAssignment.create({
        data: {
          organizationId: caller.organizationId,
          leadId: lead.id,
          previousStaffUserId: previousStaffId,
          newStaffUserId: targetStaff.id,
          assignedByUserId: caller.userId,
          reason: input.reason ?? null,
        },
        include: {
          previousStaff: { select: { id: true, fullName: true } },
          newStaff: { select: { id: true, fullName: true } },
          assignedBy: { select: { id: true, fullName: true } },
        },
      });

      const updatedLead = await tx.lead.update({
        where: { id: lead.id },
        data: {
          assignedStaffUserId: targetStaff.id,
          assignedStaffName: targetStaff.fullName,
        },
        include: LEAD_INCLUDE,
      });

      await tx.leadActivity.create({
        data: {
          organizationId: caller.organizationId,
          leadId: lead.id,
          actorUserId: caller.userId,
          type: isReassign ? "LEAD_REASSIGNED" : "LEAD_ASSIGNED",
          description: isReassign
            ? `Reassigned from ${lead.assignedStaffName ?? previousStaffId} to ${targetStaff.fullName}`
            : `Assigned to ${targetStaff.fullName}`,
          metadata: {
            previousStaffUserId: previousStaffId,
            newStaffUserId: targetStaff.id,
            reason: input.reason ?? null,
          },
        },
      });

      await tx.notification.create({
        data: {
          organizationId: caller.organizationId,
          title: isReassign ? "Lead Reassigned" : "Lead Assigned",
          description: `${lead.fullName} assigned to ${targetStaff.fullName}`,
          type: "INFO",
          href: `/crm/${lead.id}`,
        },
      });

      return { assignment, updatedLead };
    },
    { timeout: 25000, maxWait: 10000 }
  );

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "LEAD_ASSIGNED",
    targetType: "Lead",
    targetId: lead.id,
    metadata: { assignedStaffUserId: input.assignedStaffUserId },
    ipAddress,
  });

  await safeEmitAutomationEvent({
    organizationId: caller.organizationId,
    branchId: lead.branchId,
    triggerEvent: "LEAD_ASSIGNED",
    leadId: lead.id,
    dedupKeySuffix: `${lead.id}:${result.assignment.id}`,
  });

  return {
    lead: serializeLead(result.updatedLead),
    assignment: result.assignment,
  };
}

export async function getAssignmentHistory(
  caller: AuthenticatedContext,
  branchId?: string,
  page = 1,
  limit = 20
) {
  if (branchId && !caller.allBranchesAccess && !caller.branchIds.includes(branchId)) {
    throw new AppError("Forbidden: you do not have access to this branch", 403);
  }

  const where: Prisma.LeadAssignmentWhereInput = {
    organizationId: caller.organizationId,
    lead: {
      deletedAt: null,
      ...(branchId
        ? { branchId }
        : caller.allBranchesAccess
          ? {}
          : { branchId: { in: caller.branchIds } }),
    },
  };

  const skip = (page - 1) * limit;
  const [total, items] = await Promise.all([
    prisma.leadAssignment.count({ where }),
    prisma.leadAssignment.findMany({
      where,
      include: {
        lead: { select: { id: true, leadNumber: true, fullName: true, branchId: true } },
        previousStaff: { select: { id: true, fullName: true } },
        newStaff: { select: { id: true, fullName: true } },
        assignedBy: { select: { id: true, fullName: true } },
      },
      orderBy: { assignedAt: "desc" },
      skip,
      take: limit,
    }),
  ]);

  return {
    items,
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  };
}

export async function getLeadActivities(
  caller: AuthenticatedContext,
  leadId: string,
  page = 1,
  limit = 30
) {
  await getAuthorizedLeadOrThrow(caller, leadId, true);
  const skip = (page - 1) * limit;
  const where = { organizationId: caller.organizationId, leadId };
  const [total, items] = await Promise.all([
    prisma.leadActivity.count({ where }),
    prisma.leadActivity.findMany({
      where,
      include: { actor: { select: { id: true, fullName: true } } },
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    }),
  ]);
  return {
    items,
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  };
}

// -----------------------------------------------------------------------------
// FOLLOW-UPS
// -----------------------------------------------------------------------------

export async function createFollowUp(
  caller: AuthenticatedContext,
  leadId: string,
  input: CreateFollowUpInput,
  ipAddress?: string
) {
  const lead = await getAuthorizedLeadOrThrow(caller, leadId);
  const scheduledAt = new Date(input.scheduledAt);
  const staffId = input.assignedStaffUserId ?? lead.assignedStaffUserId ?? caller.userId;

  const created = await prisma.$transaction(
    async (tx) => {
      const staff = await resolveVerifiedStaffForBranch(
        tx,
        caller.organizationId,
        lead.branchId,
        staffId
      );

      const followUp = await tx.followUp.create({
        data: {
          organizationId: caller.organizationId,
          branchId: lead.branchId,
          leadId: lead.id,
          assignedStaffUserId: staff.id,
          assignedTo: staff.fullName,
          scheduledAt,
          type: input.type,
          status: FollowUpStatus.PENDING,
          notes: input.notes ?? null,
          createdByUserId: caller.userId,
        },
        include: {
          lead: { select: { id: true, leadNumber: true, fullName: true, phone: true } },
          assignedStaff: { select: { id: true, fullName: true } },
        },
      });

      await tx.lead.update({
        where: { id: lead.id },
        data: {
          nextFollowUpAt: scheduledAt,
          ...(lead.stage === "NEW" ? { stage: LeadStage.FOLLOW_UP } : {}),
        },
      });

      await tx.leadActivity.create({
        data: {
          organizationId: caller.organizationId,
          leadId: lead.id,
          actorUserId: caller.userId,
          type: "FOLLOW_UP_SCHEDULED",
          description: `Scheduled ${input.type} follow-up with ${staff.fullName} for ${scheduledAt.toISOString()}`,
          metadata: { followUpId: followUp.id, type: input.type },
        },
      });

      const hoursAway = (scheduledAt.getTime() - Date.now()) / (60 * 60 * 1000);
      if (hoursAway <= 24) {
        await tx.notification.create({
          data: {
            organizationId: caller.organizationId,
            title: hoursAway < 0 ? "Follow-up Overdue" : "Follow-up Due Soon",
            description: `${lead.fullName} (${input.type}) scheduled for ${scheduledAt.toISOString().slice(0, 16)}`,
            type: hoursAway < 0 ? "WARNING" : "INFO",
            href: `/crm/${lead.id}`,
          },
        });
      }

      return followUp;
    },
    { timeout: 25000, maxWait: 10000 }
  );

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "FOLLOW_UP_SCHEDULED",
    targetType: "FollowUp",
    targetId: created.id,
    ipAddress,
  });

  await safeEmitAutomationEvent({
    organizationId: caller.organizationId,
    branchId: lead.branchId,
    triggerEvent: "FOLLOWUP_DUE",
    leadId: lead.id,
    followUpId: created.id,
    dedupKeySuffix: `fu:${created.id}`,
  });

  return created;
}

export async function listLeadFollowUps(caller: AuthenticatedContext, leadId: string) {
  await getAuthorizedLeadOrThrow(caller, leadId, true);
  return prisma.followUp.findMany({
    where: { organizationId: caller.organizationId, leadId },
    include: { assignedStaff: { select: { id: true, fullName: true } } },
    orderBy: { scheduledAt: "asc" },
  });
}

async function getAuthorizedFollowUpOrThrow(caller: AuthenticatedContext, followUpId: string) {
  const fu = await prisma.followUp.findFirst({
    where: { id: followUpId, organizationId: caller.organizationId },
    include: { lead: true },
  });
  if (!fu) throw new AppError("Follow-up not found", 404);
  if (!caller.allBranchesAccess && !caller.branchIds.includes(fu.lead.branchId)) {
    throw new AppError("Forbidden: follow-up belongs to an unassigned branch", 403);
  }
  if (
    !hasOrgWideLeadAssignmentAccess(caller) &&
    fu.assignedStaffUserId &&
    fu.assignedStaffUserId !== caller.userId &&
    fu.lead.assignedStaffUserId &&
    fu.lead.assignedStaffUserId !== caller.userId
  ) {
    throw new AppError("Forbidden: you can only manage your own assigned follow-ups", 403);
  }
  return fu;
}

export async function updateFollowUp(
  caller: AuthenticatedContext,
  followUpId: string,
  input: UpdateFollowUpInput
) {
  const existing = await getAuthorizedFollowUpOrThrow(caller, followUpId);
  if (existing.status !== "PENDING" && existing.status !== "OVERDUE") {
    throw new AppError(`Cannot edit follow-up with status ${existing.status}`, 409);
  }

  let nextStaffName = existing.assignedTo;
  if (input.assignedStaffUserId) {
    const staff = await resolveVerifiedStaffForBranch(
      prisma,
      caller.organizationId,
      existing.lead.branchId,
      input.assignedStaffUserId
    );
    nextStaffName = staff.fullName;
  }

  return prisma.followUp.update({
    where: { id: existing.id },
    data: {
      ...(input.assignedStaffUserId
        ? { assignedStaffUserId: input.assignedStaffUserId, assignedTo: nextStaffName }
        : {}),
      ...(input.scheduledAt ? { scheduledAt: new Date(input.scheduledAt) } : {}),
      ...(input.type ? { type: input.type } : {}),
      ...(input.notes !== undefined ? { notes: input.notes } : {}),
    },
    include: {
      lead: { select: { id: true, leadNumber: true, fullName: true } },
      assignedStaff: { select: { id: true, fullName: true } },
    },
  });
}

export async function completeFollowUp(
  caller: AuthenticatedContext,
  followUpId: string,
  input: CompleteFollowUpInput,
  ipAddress?: string
) {
  const existing = await getAuthorizedFollowUpOrThrow(caller, followUpId);
  if (existing.status === "COMPLETED") {
    throw new AppError("Follow-up is already completed", 409);
  }
  if (existing.status === "CANCELLED") {
    throw new AppError("Cancelled follow-ups cannot be marked completed", 409);
  }

  const now = new Date();
  const completed = await prisma.$transaction(
    async (tx) => {
      const saved = await tx.followUp.update({
        where: { id: existing.id },
        data: {
          status: FollowUpStatus.COMPLETED,
          outcome: input.outcome,
          completedAt: now,
          completedByUserId: caller.userId,
          ...(input.notes !== undefined ? { notes: input.notes } : {}),
        },
        include: {
          lead: { select: { id: true, leadNumber: true, fullName: true } },
          assignedStaff: { select: { id: true, fullName: true } },
        },
      });

      await tx.lead.update({
        where: { id: existing.leadId },
        data: {
          lastContactedAt: now,
          ...(existing.lead.stage === "NEW" || existing.lead.stage === "FOLLOW_UP"
            ? { stage: LeadStage.CONTACTED }
            : {}),
        },
      });

      await tx.leadActivity.create({
        data: {
          organizationId: caller.organizationId,
          leadId: existing.leadId,
          actorUserId: caller.userId,
          type: "FOLLOW_UP_COMPLETED",
          description: `Completed ${existing.type} follow-up. Outcome: ${input.outcome}`,
          metadata: { followUpId: existing.id, outcome: input.outcome },
        },
      });

      await recomputeAndPersistLeadScoreTx(tx, existing.leadId, "FOLLOW_UP_COMPLETED");
      return saved;
    },
    { timeout: 25000, maxWait: 10000 }
  );

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "FOLLOW_UP_COMPLETED",
    targetType: "FollowUp",
    targetId: completed.id,
    ipAddress,
  });

  return completed;
}

export async function cancelFollowUp(
  caller: AuthenticatedContext,
  followUpId: string,
  reason: string
) {
  const existing = await getAuthorizedFollowUpOrThrow(caller, followUpId);
  if (existing.status === "COMPLETED" || existing.status === "CANCELLED") {
    throw new AppError(`Follow-up is already ${existing.status}`, 409);
  }

  return prisma.$transaction(
    async (tx) => {
      const saved = await tx.followUp.update({
        where: { id: existing.id },
        data: {
          status: FollowUpStatus.CANCELLED,
          cancelledAt: new Date(),
          cancelReason: reason,
        },
      });
      await tx.leadActivity.create({
        data: {
          organizationId: caller.organizationId,
          leadId: existing.leadId,
          actorUserId: caller.userId,
          type: "FOLLOW_UP_CANCELLED",
          description: `Cancelled ${existing.type} follow-up (${reason})`,
          metadata: { followUpId: existing.id },
        },
      });
      return saved;
    },
    { timeout: 25000, maxWait: 10000 }
  );
}

export async function queryFollowUpsByWindow(
  caller: AuthenticatedContext,
  bucket: "upcoming" | "overdue" | "today",
  branchId?: string,
  page = 1,
  limit = 20
) {
  if (branchId && !caller.allBranchesAccess && !caller.branchIds.includes(branchId)) {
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

  const where: Prisma.FollowUpWhereInput = {
    organizationId: caller.organizationId,
    lead: {
      deletedAt: null,
      isArchived: false,
      ...(branchId
        ? { branchId }
        : caller.allBranchesAccess
          ? {}
          : { branchId: { in: caller.branchIds } }),
    },
    ...(!hasOrgWideLeadAssignmentAccess(caller)
      ? {
          OR: [{ assignedStaffUserId: caller.userId }, { assignedStaffUserId: null }],
        }
      : {}),
  };

  if (bucket === "overdue") {
    where.OR = [
      { status: "OVERDUE" },
      { status: "PENDING", scheduledAt: { lt: now } },
    ];
  } else if (bucket === "today") {
    where.status = { in: ["PENDING", "OVERDUE"] };
    where.scheduledAt = { gte: todayStart, lte: todayEnd };
  } else {
    where.status = "PENDING";
    where.scheduledAt = { gte: now };
  }

  const skip = (page - 1) * limit;
  const [total, items] = await Promise.all([
    prisma.followUp.count({ where }),
    prisma.followUp.findMany({
      where,
      include: {
        lead: { select: { id: true, leadNumber: true, fullName: true, phone: true, branchId: true } },
        assignedStaff: { select: { id: true, fullName: true } },
      },
      orderBy: { scheduledAt: bucket === "overdue" ? "desc" : "asc" },
      skip,
      take: limit,
    }),
  ]);

  return {
    items: items.map((f) => ({
      ...f,
      isOverdue: (f.status === "PENDING" && f.scheduledAt < now) || f.status === "OVERDUE",
    })),
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  };
}

// -----------------------------------------------------------------------------
// TRIAL SESSIONS
// -----------------------------------------------------------------------------

export async function scheduleLeadTrial(
  caller: AuthenticatedContext,
  leadId: string,
  input: CreateTrialInput,
  ipAddress?: string
) {
  const lead = await getAuthorizedLeadOrThrow(caller, leadId);
  const branchId = input.branchId ?? lead.branchId;
  if (!caller.allBranchesAccess && !caller.branchIds.includes(branchId)) {
    throw new AppError("Forbidden: you do not have access to this branch", 403);
  }

  const startTime = new Date(input.startTime);
  const endTime = new Date(startTime.getTime() + input.durationMinutes * 60000);
  const org = await prisma.organization.findFirst({
    where: { id: caller.organizationId },
    select: { timezone: true },
  });
  const tz = org?.timezone ?? "Asia/Kolkata";
  const parts = getZonedDateParts(startTime, tz);
  const trialDate = zonedStartOfDayUtc(parts.year, parts.month, parts.day, tz);

  if (input.trainerId) {
    const trainer = await prisma.trainer.findFirst({
      where: { id: input.trainerId, organizationId: caller.organizationId, deletedAt: null },
      select: { id: true },
    });
    if (!trainer) throw new AppError("Trainer not found in your organization", 404);
  }

  const trial = await prisma.$transaction(
    async (tx) => {
      const lockResource = input.trainerId
        ? `trial-trainer:${input.trainerId}`
        : `trial-lead:${lead.id}`;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockResource}))`;

      if (input.trainerId) {
        const trainerConflict = await tx.leadTrial.findFirst({
          where: {
            organizationId: caller.organizationId,
            trainerId: input.trainerId,
            status: { in: ["SCHEDULED", "CONFIRMED"] },
            startTime: { lt: endTime },
            endTime: { gt: startTime },
          },
          select: { id: true, startTime: true, endTime: true },
        });
        if (trainerConflict) {
          throw new AppError(
            "Trainer already has a conflicting trial session scheduled during this time window",
            409
          );
        }
      }

      const leadConflict = await tx.leadTrial.findFirst({
        where: {
          organizationId: caller.organizationId,
          leadId: lead.id,
          status: { in: ["SCHEDULED", "CONFIRMED"] },
          startTime: { lt: endTime },
          endTime: { gt: startTime },
        },
        select: { id: true },
      });
      if (leadConflict) {
        throw new AppError("Lead already has a trial scheduled during this time window", 409);
      }

      const created = await tx.leadTrial.create({
        data: {
          organizationId: caller.organizationId,
          branchId,
          leadId: lead.id,
          trainerId: input.trainerId ?? null,
          trialDate,
          startTime,
          endTime,
          durationMinutes: input.durationMinutes,
          workoutCategory: input.workoutCategory ?? null,
          trialType: input.trialType,
          feeInr: input.trialType === "FREE" ? 0 : input.feeInr,
          status: TrialStatus.SCHEDULED,
          notes: input.notes ?? null,
          createdByUserId: caller.userId,
        },
        include: {
          lead: { select: { id: true, leadNumber: true, fullName: true } },
          trainer: { select: { id: true, fullName: true, specialty: true } },
          branch: { select: { id: true, code: true, name: true } },
        },
      });

      if (lead.stage !== "CONVERTED" && lead.stage !== "LOST") {
        await tx.lead.update({
          where: { id: lead.id },
          data: { stage: LeadStage.TRIAL_SCHEDULED },
        });
      }

      await tx.leadActivity.create({
        data: {
          organizationId: caller.organizationId,
          leadId: lead.id,
          actorUserId: caller.userId,
          type: "TRIAL_SCHEDULED",
          description: `Scheduled ${input.trialType} trial (${input.durationMinutes} min) on ${startTime.toISOString()}`,
          metadata: { trialId: created.id, trainerId: input.trainerId ?? null },
        },
      });

      await recomputeAndPersistLeadScoreTx(tx, lead.id, "TRIAL_SCHEDULED");

      await tx.notification.create({
        data: {
          organizationId: caller.organizationId,
          title: "Trial Scheduled",
          description: `${lead.fullName} trial booked for ${startTime.toISOString().slice(0, 16)}`,
          type: "INFO",
          href: `/crm/${lead.id}`,
        },
      });

      return created;
    },
    { timeout: 25000, maxWait: 10000 }
  );

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "LEAD_TRIAL_SCHEDULED",
    targetType: "LeadTrial",
    targetId: trial.id,
    ipAddress,
  });

  await safeEmitAutomationEvent({
    organizationId: caller.organizationId,
    branchId: branchId,
    triggerEvent: "TRIAL_BOOKED",
    leadId: lead.id,
    trialId: trial.id,
    dedupKeySuffix: `trial:${trial.id}`,
  });

  return { ...trial, feeInr: Number(trial.feeInr) };
}

export async function listLeadTrials(caller: AuthenticatedContext, leadId: string) {
  await getAuthorizedLeadOrThrow(caller, leadId, true);
  const trials = await prisma.leadTrial.findMany({
    where: { organizationId: caller.organizationId, leadId },
    include: {
      trainer: { select: { id: true, fullName: true, specialty: true } },
      branch: { select: { id: true, code: true, name: true } },
    },
    orderBy: { startTime: "desc" },
  });
  return trials.map((t) => ({ ...t, feeInr: Number(t.feeInr) }));
}

export async function updateTrial(
  caller: AuthenticatedContext,
  trialId: string,
  input: UpdateTrialInput
) {
  const existing = await prisma.leadTrial.findFirst({
    where: { id: trialId, organizationId: caller.organizationId },
  });
  if (!existing) throw new AppError("Trial not found", 404);
  await getAuthorizedLeadOrThrow(caller, existing.leadId);

  const nextStart = input.startTime ? new Date(input.startTime) : existing.startTime;
  const nextDuration = input.durationMinutes ?? existing.durationMinutes;
  const nextEnd = new Date(nextStart.getTime() + nextDuration * 60000);
  const nextTrainer = input.trainerId !== undefined ? input.trainerId : existing.trainerId;

  if (nextTrainer) {
    const conflict = await prisma.leadTrial.findFirst({
      where: {
        organizationId: caller.organizationId,
        id: { not: existing.id },
        trainerId: nextTrainer,
        status: { in: ["SCHEDULED", "CONFIRMED"] },
        startTime: { lt: nextEnd },
        endTime: { gt: nextStart },
      },
      select: { id: true },
    });
    if (conflict) throw new AppError("Trainer schedule conflict for trial window", 409);
  }

  const updated = await prisma.leadTrial.update({
    where: { id: existing.id },
    data: {
      ...(input.trainerId !== undefined ? { trainerId: input.trainerId } : {}),
      startTime: nextStart,
      endTime: nextEnd,
      durationMinutes: nextDuration,
      ...(input.workoutCategory !== undefined ? { workoutCategory: input.workoutCategory } : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
      ...(input.notes !== undefined ? { notes: input.notes } : {}),
    },
  });
  return { ...updated, feeInr: Number(updated.feeInr) };
}

export async function completeTrial(
  caller: AuthenticatedContext,
  trialId: string,
  input: CompleteTrialInput
) {
  const existing = await prisma.leadTrial.findFirst({
    where: { id: trialId, organizationId: caller.organizationId },
    include: { lead: true },
  });
  if (!existing) throw new AppError("Trial not found", 404);
  await getAuthorizedLeadOrThrow(caller, existing.leadId);
  if (existing.status === "COMPLETED" || existing.status === "CANCELLED") {
    throw new AppError(`Trial is already ${existing.status}`, 409);
  }

  const now = new Date();
  const nextTrialStatus = input.attended ? TrialStatus.COMPLETED : TrialStatus.NO_SHOW;

  const updated = await prisma.$transaction(
    async (tx) => {
      const saved = await tx.leadTrial.update({
        where: { id: existing.id },
        data: {
          status: nextTrialStatus,
          outcome: input.outcome,
          completedAt: now,
          ...(input.notes !== undefined ? { notes: input.notes } : {}),
        },
      });

      if (input.attended && existing.lead.stage !== "CONVERTED" && existing.lead.stage !== "LOST") {
        await tx.lead.update({
          where: { id: existing.leadId },
          data: { stage: LeadStage.TRIAL_COMPLETED, lastContactedAt: now },
        });
      }

      await tx.leadActivity.create({
        data: {
          organizationId: caller.organizationId,
          leadId: existing.leadId,
          actorUserId: caller.userId,
          type: "TRIAL_COMPLETED",
          description: `Trial marked ${nextTrialStatus}. Outcome: ${input.outcome}`,
          metadata: { trialId: existing.id, status: nextTrialStatus },
        },
      });

      await recomputeAndPersistLeadScoreTx(tx, existing.leadId, "TRIAL_COMPLETED");
      return saved;
    },
    { timeout: 25000, maxWait: 10000 }
  );

  return { ...updated, feeInr: Number(updated.feeInr) };
}

export async function cancelTrial(
  caller: AuthenticatedContext,
  trialId: string,
  reason: string
) {
  const existing = await prisma.leadTrial.findFirst({
    where: { id: trialId, organizationId: caller.organizationId },
  });
  if (!existing) throw new AppError("Trial not found", 404);
  await getAuthorizedLeadOrThrow(caller, existing.leadId);
  if (existing.status === "COMPLETED" || existing.status === "CANCELLED") {
    throw new AppError(`Trial is already ${existing.status}`, 409);
  }

  return prisma.$transaction(
    async (tx) => {
      const saved = await tx.leadTrial.update({
        where: { id: existing.id },
        data: { status: TrialStatus.CANCELLED, cancelledAt: new Date(), outcome: reason },
      });
      await tx.leadActivity.create({
        data: {
          organizationId: caller.organizationId,
          leadId: existing.leadId,
          actorUserId: caller.userId,
          type: "TRIAL_CANCELLED",
          description: `Trial cancelled (${reason})`,
          metadata: { trialId: existing.id },
        },
      });
      return { ...saved, feeInr: Number(saved.feeInr) };
    },
    { timeout: 25000, maxWait: 10000 }
  );
}

// -----------------------------------------------------------------------------
// TRANSACTIONAL LEAD-TO-MEMBER CONVERSION
// -----------------------------------------------------------------------------

export async function convertLeadToMember(
  caller: AuthenticatedContext,
  leadId: string,
  input: ConvertLeadInput,
  ipAddress?: string
) {
  const lead = await getAuthorizedLeadOrThrow(caller, leadId);
  const targetBranchId = input.branchId ?? lead.branchId;
  if (!caller.allBranchesAccess && !caller.branchIds.includes(targetBranchId)) {
    throw new AppError("Forbidden: you do not have access to this branch", 403);
  }

  const org = await prisma.organization.findFirst({
    where: { id: caller.organizationId, deletedAt: null },
    select: {
      id: true,
      timezone: true,
      allowPendingPaymentActivation: true,
      enforceUniqueMemberPhone: true,
      enforceUniqueMemberEmail: true,
    },
  });
  if (!org) throw new AppError("Organization not found", 404);

  if (input.assignedTrainerId) {
    const t = await prisma.trainer.findFirst({
      where: { id: input.assignedTrainerId, organizationId: caller.organizationId, deletedAt: null },
      select: { id: true },
    });
    if (!t) throw new AppError("Assigned trainer not found in your organization", 404);
  }

  const canSensitive = canViewSensitiveMemberData(caller);

  const result = await prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"lead-conv:" + lead.id}))`;

      const freshLead = await tx.lead.findFirst({
        where: { id: lead.id, organizationId: caller.organizationId },
      });
      if (!freshLead) throw new AppError("Lead not found", 404);
      if (freshLead.convertedMemberId || freshLead.stage === "CONVERTED") {
        throw new AppError("This lead has already been converted to a member", 409);
      }

      const branch = await tx.branch.findFirst({
        where: { id: targetBranchId, organizationId: caller.organizationId, deletedAt: null },
        select: { id: true, name: true },
      });
      if (!branch) throw new AppError("Branch not found in your organization", 404);

      const finalPhone = input.phone ?? freshLead.phone;
      const finalEmail = input.email !== undefined ? input.email : freshLead.email;

      await assertNoDuplicateActiveMember(tx, {
        organizationId: caller.organizationId,
        phone: finalPhone,
        email: finalEmail,
        enforcePhone: org.enforceUniqueMemberPhone,
        enforceEmail: org.enforceUniqueMemberEmail,
      });

      const names = splitFullName(
        input.fullName ?? freshLead.fullName,
        input.firstName,
        input.lastName
      );
      const memberCode = await generateNextMemberCode(tx, caller.organizationId);
      const now = new Date();

      const member = await tx.member.create({
        data: {
          organizationId: caller.organizationId,
          branchId: targetBranchId,
          assignedTrainerId: input.assignedTrainerId ?? null,
          memberCode,
          firstName: names.firstName,
          lastName: names.lastName,
          fullName: names.fullName,
          dateOfBirth: input.dateOfBirth
            ? new Date(input.dateOfBirth)
            : freshLead.dateOfBirth ?? null,
          gender: input.gender ?? freshLead.gender ?? "MALE",
          email: finalEmail,
          phone: finalPhone,
          address: input.address ?? freshLead.location ?? null,
          city: input.city ?? null,
          state: input.state ?? null,
          country: input.country ?? "India",
          postalCode: input.postalCode ?? null,
          emergencyContactName: input.emergencyContactName ?? null,
          emergencyContactRelation: input.emergencyContactRelation ?? null,
          emergencyContactPhone: input.emergencyContactPhone ?? null,
          emergencyContact:
            [input.emergencyContactName, input.emergencyContactPhone].filter(Boolean).join(" • ") ||
            null,
          fitnessGoal: input.fitnessGoal ?? freshLead.fitnessGoal ?? null,
          medicalNotes: canSensitive ? (input.medicalNotes ?? null) : null,
          notes: input.notes ?? freshLead.notes ?? null,
          source: freshLead.source,
          status: MemberStatus.ACTIVE,
          joinDate: now,
        },
        include: {
          branch: { select: { id: true, name: true, code: true } },
          assignedTrainer: {
            select: { id: true, fullName: true, specialty: true, employeeCode: true },
          },
        },
      });

      await tx.memberActivity.create({
        data: {
          organizationId: caller.organizationId,
          branchId: targetBranchId,
          memberId: member.id,
          actorUserId: caller.userId,
          type: "MEMBER_CREATED",
          title: "Member converted from CRM lead",
          description: `Converted from lead ${freshLead.leadNumber ?? freshLead.id} (${freshLead.source})`,
          metadata: { leadId: freshLead.id },
        },
      });

      let membership = null;
      const planIdToAssign = input.membershipPlanId;
      if (planIdToAssign) {
        const plan = await tx.membershipPlan.findFirst({
          where: { id: planIdToAssign, organizationId: caller.organizationId, deletedAt: null },
        });
        if (!plan || !plan.isActive) {
          throw new AppError("Selected membership plan is invalid or inactive", 400);
        }
        if (plan.allowedBranchIds.length > 0 && !plan.allowedBranchIds.includes(targetBranchId)) {
          throw new AppError("Selected membership plan is not available at this branch", 400);
        }

        const pricing = computePlanPricing({
          basePriceInr: Number(plan.priceInr),
          registrationFeeInr: Number(plan.setupFeeInr),
          discountInr: input.discountInr ?? Number(plan.defaultDiscountInr),
          gstPct: Number(plan.gstPct),
        });

        const rawStart = input.startDate ? new Date(input.startDate) : now;
        const sp = getZonedDateParts(rawStart, org.timezone);
        const startDate = zonedStartOfDayUtc(sp.year, sp.month, sp.day, org.timezone);
        const endDate = calculateExpiryDateInZone({
          startDate,
          durationValue: plan.durationValue,
          durationUnit: plan.durationUnit,
          timeZone: org.timezone,
        });

        // Do not mark unpaid membership as paid/active unless verified payment reference or org policy permits
        const hasVerifiedPaid =
          input.paymentStatus === "PAID" && Boolean(input.paymentReference?.trim());
        const msStatus: MembershipStatus =
          hasVerifiedPaid || org.allowPendingPaymentActivation ? "ACTIVE" : "PENDING_PAYMENT";

        membership = await tx.membership.create({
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
            paymentStatus: hasVerifiedPaid ? "PAID" : "PENDING",
            paymentReference: input.paymentReference ?? null,
            createdByUserId: caller.userId,
            status: msStatus,
          },
        });
      }

      await tx.lead.update({
        where: { id: freshLead.id },
        data: {
          stage: LeadStage.CONVERTED,
          convertedMemberId: member.id,
          convertedAt: now,
          convertedByUserId: caller.userId,
        },
      });

      await tx.leadActivity.create({
        data: {
          organizationId: caller.organizationId,
          leadId: freshLead.id,
          actorUserId: caller.userId,
          type: "LEAD_CONVERTED",
          description: `Converted to member ${member.memberCode} (${member.fullName})`,
          metadata: {
            memberId: member.id,
            memberCode: member.memberCode,
            membershipId: membership?.id ?? null,
          },
        },
      });

      await recomputeAndPersistLeadScoreTx(tx, freshLead.id, "LEAD_CONVERTED");

      await tx.notification.create({
        data: {
          organizationId: caller.organizationId,
          title: "Lead Converted to Member",
          description: `${freshLead.fullName} converted to member ${member.memberCode}`,
          type: "SUCCESS",
          href: `/members/${member.id}`,
        },
      });

      const updatedLead = await tx.lead.findUniqueOrThrow({
        where: { id: freshLead.id },
        include: LEAD_INCLUDE,
      });

      return { lead: updatedLead, member, membership };
    },
    { timeout: 45000, maxWait: 20000 }
  );

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "LEAD_CONVERTED",
    targetType: "Lead",
    targetId: result.lead.id,
    metadata: { memberId: result.member.id, membershipId: result.membership?.id ?? null },
    ipAddress,
  });

  return {
    lead: serializeLead(result.lead),
    member: serializeMember(result.member, canSensitive),
    membership: result.membership,
  };
}

// -----------------------------------------------------------------------------
// BOUNDED CSV IMPORT & EXPORT
// -----------------------------------------------------------------------------

export async function importLeads(
  caller: AuthenticatedContext,
  input: ImportLeadsInput,
  ipAddress?: string
) {
  if (!caller.allBranchesAccess && !caller.branchIds.includes(input.branchId)) {
    throw new AppError("Forbidden: you do not have access to this branch", 403);
  }
  const branch = await prisma.branch.findFirst({
    where: { id: input.branchId, organizationId: caller.organizationId, deletedAt: null },
    select: { id: true },
  });
  if (!branch) throw new AppError("Branch not found in your organization", 404);

  const rawRows = input.rows ?? (input.csv ? parseCsvToRecords(input.csv) : []);
  if (rawRows.length === 0) {
    throw new AppError("No lead rows found to import", 400);
  }
  if (rawRows.length > 500) {
    throw new AppError("Import exceeds synchronous maximum of 500 rows per upload", 400);
  }

  // Preload active phones/emails in org to detect duplicates deterministically
  const existingLeads = await prisma.lead.findMany({
    where: { organizationId: caller.organizationId, deletedAt: null, isArchived: false },
    select: { phone: true, email: true },
  });
  const seenPhones = new Set(existingLeads.map((l) => l.phone.trim()));
  const seenEmails = new Set(
    existingLeads.map((l) => l.email?.toLowerCase()).filter((e): e is string => Boolean(e))
  );

  const errors: Array<{ rowNumber: number; fullName: string; phone: string; error: string }> = [];
  const parsedItems: Array<{ rowNumber: number; parsed: CreateLeadInput }> = [];

  rawRows.forEach((raw, idx) => {
    const rowNumber = idx + 1;
    const candidate = {
      ...raw,
      branchId: input.branchId,
    };
    const res = createLeadSchema.safeParse(candidate);
    if (!res.success) {
      const msg = res.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
      errors.push({
        rowNumber,
        fullName: String((raw as Record<string, unknown>).fullName ?? ""),
        phone: String((raw as Record<string, unknown>).phone ?? ""),
        error: msg,
      });
      return;
    }

    const phone = res.data.phone;
    const email = res.data.email ?? null;
    if (seenPhones.has(phone) || (email && seenEmails.has(email))) {
      errors.push({
        rowNumber,
        fullName: res.data.fullName,
        phone,
        error: "Duplicate active phone or email detected",
      });
      return;
    }

    seenPhones.add(phone);
    if (email) seenEmails.add(email);
    parsedItems.push({ rowNumber, parsed: res.data });
  });

  const importedIds: string[] = [];
  if (parsedItems.length > 0) {
    await prisma.$transaction(
      async (tx) => {
        for (const item of parsedItems) {
          const leadNumber = await generateNextDocumentNumber(tx, {
            organizationId: caller.organizationId,
            prefix: "LED",
          });
          const lead = await tx.lead.create({
            data: {
              organizationId: caller.organizationId,
              branchId: input.branchId,
              leadNumber,
              fullName: item.parsed.fullName,
              phone: item.parsed.phone,
              email: item.parsed.email ?? null,
              gender: item.parsed.gender ?? null,
              age: item.parsed.age ?? null,
              location: item.parsed.location ?? null,
              source: item.parsed.source,
              interestPlan: item.parsed.interestPlan ?? null,
              fitnessGoal: item.parsed.fitnessGoal ?? null,
              estimatedValueInr: item.parsed.estimatedValueInr ?? item.parsed.budget ?? 0,
              stage: item.parsed.stage ?? item.parsed.status ?? "NEW",
              priority: item.parsed.priority,
              notes: item.parsed.notes ?? null,
              createdByUserId: caller.userId,
            },
          });
          await tx.leadActivity.create({
            data: {
              organizationId: caller.organizationId,
              leadId: lead.id,
              actorUserId: caller.userId,
              type: "LEAD_CREATED",
              description: `Imported lead ${lead.fullName} (${lead.leadNumber}) via CSV`,
            },
          });
          await recomputeAndPersistLeadScoreTx(tx, lead.id, "CSV_IMPORT");
          importedIds.push(lead.id);
        }
      },
      { timeout: 45000, maxWait: 20000 }
    );
  }

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "LEADS_IMPORTED",
    targetType: "Lead",
    metadata: { totalRows: rawRows.length, importedCount: importedIds.length, failedCount: errors.length },
    ipAddress,
  });

  const errorReportCsv =
    errors.length > 0
      ? serializeToCsv(
          ["rowNumber", "fullName", "phone", "error"],
          errors.map((e) => [e.rowNumber, e.fullName, e.phone, e.error])
        )
      : null;

  return {
    summary: {
      totalRows: rawRows.length,
      importedCount: importedIds.length,
      failedCount: errors.length,
    },
    importedLeadIds: importedIds,
    errors,
    errorReportCsv,
  };
}

export async function exportLeadsCsv(caller: AuthenticatedContext, query: ListLeadsQuery) {
  const result = await listOrSearchLeads(caller, { ...query, page: 1, limit: 100 });
  const headers = [
    "leadNumber",
    "fullName",
    "phone",
    "email",
    "source",
    "status",
    "priority",
    "score",
    "scoreCategory",
    "interestPlan",
    "budget",
    "assignedStaffName",
    "createdAt",
  ];
  const csv = serializeToCsv(
    headers,
    result.items.map((l) => [
      l.leadNumber,
      l.fullName,
      l.phone,
      l.email,
      l.source,
      l.status,
      l.priority,
      l.score,
      l.scoreCategory,
      l.interestPlan,
      l.budget,
      l.assignedStaffName,
      l.createdAt.toISOString(),
    ])
  );
  return { csv, count: result.items.length };
}
