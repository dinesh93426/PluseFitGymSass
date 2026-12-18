import { AssignmentStatus, Prisma, TrainerStatus } from "@prisma/client";
import { prisma } from "../../config/database";
import { AuthenticatedContext } from "../../middleware/tenantContext";
import { recordAuditLog } from "../../services/audit.service";
import { AppError } from "../../utils/apiResponse";
import { generateNextDocumentNumber } from "../billing/sequence.service";
import { canViewStaffSalary } from "../staff/staff.service";
import {
  AssignMemberTrainerInput,
  CreateAvailabilitySlotInput,
  CreateTrainerInput,
  ListTrainersQuery,
  RemoveMemberTrainerInput,
  TrainerScheduleQuery,
  UpdateAvailabilitySlotInput,
  UpdateTrainerInput,
} from "./trainers.validation";

function serializeTrainer(t: {
  id: string;
  organizationId: string;
  branchId: string;
  staffId: string | null;
  employeeCode: string;
  fullName: string;
  phone: string;
  email: string;
  specialty: string;
  specializations: string[];
  certifications: string[];
  skills: string[];
  availableBranchIds: string[];
  workingHoursJson: Prisma.JsonValue;
  maxActiveMembers: number;
  profileDescription: string | null;
  experienceYears: number;
  commissionPct: Prisma.Decimal;
  baseSalaryInr: Prisma.Decimal;
  employmentType: string;
  status: TrainerStatus;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  branch?: { id: string; code: string; name: string };
  staff?: { id: string; employeeCode: string; department: string } | null;
  _count?: { assignedMembers?: number; assignments?: number; classSessions?: number };
}, includeSalary: boolean) {
  return {
    id: t.id,
    organizationId: t.organizationId,
    branchId: t.branchId,
    branch: t.branch,
    staffId: t.staffId,
    staff: t.staff ?? null,
    employeeCode: t.employeeCode,
    fullName: t.fullName,
    phone: t.phone,
    email: t.email,
    specialty: t.specialty,
    specializations: t.specializations.length > 0 ? t.specializations : [t.specialty],
    certifications: t.certifications,
    skills: t.skills,
    availableBranchIds: t.availableBranchIds.length > 0 ? t.availableBranchIds : [t.branchId],
    workingHoursJson: t.workingHoursJson,
    maxActiveMembers: t.maxActiveMembers,
    profileDescription: t.profileDescription,
    experienceYears: t.experienceYears,
    commissionPct: Number(t.commissionPct),
    ...(includeSalary ? { baseSalaryInr: Number(t.baseSalaryInr) } : {}),
    employmentType: t.employmentType,
    status: t.status,
    isActive: t.isActive,
    assignedMembersCount: t._count?.assignments ?? t._count?.assignedMembers ?? 0,
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
  };
}

const TRAINER_INCLUDE = {
  branch: { select: { id: true, code: true, name: true } },
  staff: { select: { id: true, employeeCode: true, department: true } },
  _count: {
    select: {
      assignments: { where: { status: AssignmentStatus.ACTIVE } },
      classSessions: true,
    },
  },
} as const;

export async function getAuthorizedTrainerOrThrow(
  caller: AuthenticatedContext,
  trainerId: string
) {
  const trainer = await prisma.trainer.findFirst({
    where: { id: trainerId, organizationId: caller.organizationId, deletedAt: null },
    include: TRAINER_INCLUDE,
  });
  if (!trainer) throw new AppError("Trainer not found", 404);
  const branchPool =
    trainer.availableBranchIds.length > 0 ? trainer.availableBranchIds : [trainer.branchId];
  if (
    !caller.allBranchesAccess &&
    !branchPool.some((b) => caller.branchIds.includes(b))
  ) {
    throw new AppError("Forbidden: trainer belongs to an unassigned branch", 403);
  }
  return trainer;
}

export async function createTrainer(
  caller: AuthenticatedContext,
  input: CreateTrainerInput,
  ipAddress?: string
) {
  if (input.baseSalaryInr !== undefined && !canViewStaffSalary(caller)) {
    throw new AppError("Forbidden: missing permission staff.salary.view to set trainer salary details", 403);
  }

  if (!caller.allBranchesAccess && !caller.branchIds.includes(input.branchId)) {
    throw new AppError("Forbidden: you do not have access to this branch", 403);
  }

  const branchSet = Array.from(new Set([input.branchId, ...input.availableBranchIds]));
  if (!caller.allBranchesAccess && !branchSet.every((b) => caller.branchIds.includes(b))) {
    throw new AppError("Forbidden: availableBranchIds include an unassigned branch", 403);
  }
  const branchCount = await prisma.branch.count({
    where: { organizationId: caller.organizationId, id: { in: branchSet }, deletedAt: null },
  });
  if (branchCount !== branchSet.length) {
    throw new AppError("One or more branches not found in your organization", 404);
  }

  if (input.staffId) {
    const staff = await prisma.staff.findFirst({
      where: { id: input.staffId, organizationId: caller.organizationId, deletedAt: null },
      select: { id: true, trainer: { select: { id: true } } },
    });
    if (!staff) throw new AppError("Staff record not found in your organization", 404);
    if (staff.trainer) {
      throw new AppError("This staff record is already linked to a trainer profile", 409);
    }
  }

  const created = await prisma.$transaction(async (tx) => {
    const employeeCode =
      input.employeeCode?.trim() ||
      (await generateNextDocumentNumber(tx, {
        organizationId: caller.organizationId,
        prefix: "TRN",
      }));

    const dup = await tx.trainer.findFirst({
      where: { organizationId: caller.organizationId, employeeCode },
      select: { id: true },
    });
    if (dup) throw new AppError(`Trainer employeeCode "${employeeCode}" already exists`, 409);

    return tx.trainer.create({
      data: {
        organizationId: caller.organizationId,
        branchId: input.branchId,
        staffId: input.staffId ?? null,
        employeeCode,
        fullName: input.fullName,
        phone: input.phone,
        email: input.email,
        specialty: input.specialty ?? input.specializations[0] ?? "PERSONAL_TRAINING",
        specializations: input.specializations,
        certifications: input.certifications,
        skills: input.skills,
        availableBranchIds: branchSet,
        workingHoursJson: input.workingHoursJson as Prisma.InputJsonValue,
        maxActiveMembers: input.maxActiveMembers,
        profileDescription: input.profileDescription ?? null,
        experienceYears: input.experienceYears,
        commissionPct: input.commissionPct,
        baseSalaryInr: input.baseSalaryInr ?? 0,
        employmentType: input.employmentType,
        status: input.status,
        isActive: input.status === TrainerStatus.ACTIVE,
      },
      include: TRAINER_INCLUDE,
    });
  });

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "TRAINER_CREATED",
    targetType: "Trainer",
    targetId: created.id,
    metadata: { employeeCode: created.employeeCode, specializations: created.specializations },
    ipAddress,
  });

  return serializeTrainer(created, canViewStaffSalary(caller));
}

export async function listTrainers(caller: AuthenticatedContext, query: ListTrainersQuery) {
  if (query.branchId && !caller.allBranchesAccess && !caller.branchIds.includes(query.branchId)) {
    throw new AppError("Forbidden: you do not have access to this branch", 403);
  }

  const branchClause: Prisma.TrainerWhereInput = query.branchId
    ? { OR: [{ branchId: query.branchId }, { availableBranchIds: { has: query.branchId } }] }
    : caller.allBranchesAccess
      ? {}
      : {
          OR: [
            { branchId: { in: caller.branchIds } },
            { availableBranchIds: { hasSome: caller.branchIds } },
          ],
        };

  const filters: Prisma.TrainerWhereInput[] = [];
  if (Object.keys(branchClause).length > 0) filters.push(branchClause);
  if (query.specialization) {
    filters.push({
      OR: [
        { specializations: { has: query.specialization } },
        { specialty: { contains: query.specialization, mode: "insensitive" } },
      ],
    });
  }
  if (query.q) {
    filters.push({
      OR: [
        { fullName: { contains: query.q, mode: "insensitive" } },
        { employeeCode: { contains: query.q, mode: "insensitive" } },
        { specialty: { contains: query.q, mode: "insensitive" } },
      ],
    });
  }

  const where: Prisma.TrainerWhereInput = {
    organizationId: caller.organizationId,
    deletedAt: null,
    ...(filters.length > 0 ? { AND: filters } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
  };

  const skip = (query.page - 1) * query.limit;
  const [total, items] = await Promise.all([
    prisma.trainer.count({ where }),
    prisma.trainer.findMany({
      where,
      include: TRAINER_INCLUDE,
      orderBy: { fullName: "asc" },
      skip,
      take: query.limit,
    }),
  ]);

  return {
    items: items.map((item) => serializeTrainer(item, canViewStaffSalary(caller))),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function getTrainerById(caller: AuthenticatedContext, trainerId: string) {
  const trainer = await getAuthorizedTrainerOrThrow(caller, trainerId);
  return serializeTrainer(trainer, canViewStaffSalary(caller));
}

export async function updateTrainer(
  caller: AuthenticatedContext,
  trainerId: string,
  input: UpdateTrainerInput,
  ipAddress?: string
) {
  const existing = await getAuthorizedTrainerOrThrow(caller, trainerId);
  if (input.baseSalaryInr !== undefined && !canViewStaffSalary(caller)) {
    throw new AppError("Forbidden: missing permission staff.salary.view to update trainer salary details", 403);
  }

  let branchSet: string[] | undefined;
  if (input.branchId || input.availableBranchIds) {
    const primary = input.branchId ?? existing.branchId;
    const list = input.availableBranchIds ?? existing.availableBranchIds;
    branchSet = Array.from(new Set([primary, ...list]));
    if (!caller.allBranchesAccess && !branchSet.every((b) => caller.branchIds.includes(b))) {
      throw new AppError("Forbidden: availableBranchIds include an unassigned branch", 403);
    }
    const cnt = await prisma.branch.count({
      where: { organizationId: caller.organizationId, id: { in: branchSet }, deletedAt: null },
    });
    if (cnt !== branchSet.length) {
      throw new AppError("One or more branches not found in your organization", 404);
    }
  }

  const nextStatus =
    input.status ?? (input.isActive !== undefined ? (input.isActive ? "ACTIVE" : "INACTIVE") : undefined);

  const updated = await prisma.trainer.update({
    where: { id: existing.id },
    data: {
      ...(input.branchId !== undefined ? { branchId: input.branchId } : {}),
      ...(branchSet ? { availableBranchIds: branchSet } : {}),
      ...(input.staffId !== undefined ? { staffId: input.staffId } : {}),
      ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
      ...(input.phone !== undefined ? { phone: input.phone } : {}),
      ...(input.email !== undefined ? { email: input.email } : {}),
      ...(input.specialty !== undefined ? { specialty: input.specialty } : {}),
      ...(input.specializations !== undefined
        ? {
            specializations: input.specializations,
            ...(input.specialty === undefined && input.specializations[0]
              ? { specialty: input.specializations[0] }
              : {}),
          }
        : {}),
      ...(input.certifications !== undefined ? { certifications: input.certifications } : {}),
      ...(input.skills !== undefined ? { skills: input.skills } : {}),
      ...(input.workingHoursJson !== undefined
        ? { workingHoursJson: input.workingHoursJson as Prisma.InputJsonValue }
        : {}),
      ...(input.maxActiveMembers !== undefined ? { maxActiveMembers: input.maxActiveMembers } : {}),
      ...(input.experienceYears !== undefined ? { experienceYears: input.experienceYears } : {}),
      ...(input.commissionPct !== undefined ? { commissionPct: input.commissionPct } : {}),
      ...(input.baseSalaryInr !== undefined ? { baseSalaryInr: input.baseSalaryInr } : {}),
      ...(input.employmentType !== undefined ? { employmentType: input.employmentType } : {}),
      ...(nextStatus !== undefined
        ? { status: nextStatus, isActive: nextStatus === "ACTIVE" }
        : {}),
      ...(input.profileDescription !== undefined
        ? { profileDescription: input.profileDescription }
        : {}),
    },
    include: TRAINER_INCLUDE,
  });

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "TRAINER_UPDATED",
    targetType: "Trainer",
    targetId: updated.id,
    ipAddress,
  });

  return serializeTrainer(updated, canViewStaffSalary(caller));
}

// -----------------------------------------------------------------------------
// TRAINER MEMBER ASSIGNMENT (WITH AVAILABILITY & CAPACITY CHECK + HISTORY)
// -----------------------------------------------------------------------------

export async function assignMemberToTrainer(
  caller: AuthenticatedContext,
  trainerId: string,
  input: AssignMemberTrainerInput,
  ipAddress?: string
) {
  const trainer = await getAuthorizedTrainerOrThrow(caller, trainerId);
  if (!trainer.isActive || trainer.status !== "ACTIVE") {
    throw new AppError(`Trainer "${trainer.fullName}" is currently ${trainer.status} and cannot take new assignments`, 400);
  }

  const result = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"trainer-assign:" + trainer.id}))`;

    const member = await tx.member.findFirst({
      where: { id: input.memberId, organizationId: caller.organizationId, deletedAt: null },
      select: { id: true, branchId: true, fullName: true, memberCode: true, status: true },
    });
    if (!member) throw new AppError("Member not found in your organization", 404);
    if (member.status === "ARCHIVED") {
      throw new AppError("Cannot assign a trainer to an archived member", 400);
    }

    const branchId = input.branchId ?? member.branchId;
    if (!caller.allBranchesAccess && !caller.branchIds.includes(branchId)) {
      throw new AppError("Forbidden: you do not have access to this branch", 403);
    }

    const allowedBranches =
      trainer.availableBranchIds.length > 0 ? trainer.availableBranchIds : [trainer.branchId];
    if (!allowedBranches.includes(branchId)) {
      throw new AppError("Trainer is not available at the member's branch", 400);
    }

    // Check active capacity
    const activeCount = await tx.trainerAssignment.count({
      where: {
        organizationId: caller.organizationId,
        trainerId: trainer.id,
        status: AssignmentStatus.ACTIVE,
      },
    });
    const alreadyAssignedSameTrainer = await tx.trainerAssignment.findFirst({
      where: {
        organizationId: caller.organizationId,
        trainerId: trainer.id,
        memberId: member.id,
        status: AssignmentStatus.ACTIVE,
      },
    });
    if (alreadyAssignedSameTrainer) {
      throw new AppError("Member is already actively assigned to this trainer", 409);
    }
    if (activeCount >= trainer.maxActiveMembers) {
      throw new AppError(
        `Trainer capacity reached (${activeCount}/${trainer.maxActiveMembers} active members)`,
        409
      );
    }

    // Mark any prior active trainer assignment for this member as REPLACED
    await tx.trainerAssignment.updateMany({
      where: {
        organizationId: caller.organizationId,
        memberId: member.id,
        status: AssignmentStatus.ACTIVE,
      },
      data: {
        status: AssignmentStatus.REPLACED,
        unassignedAt: new Date(),
      },
    });

    const assignment = await tx.trainerAssignment.create({
      data: {
        organizationId: caller.organizationId,
        branchId,
        trainerId: trainer.id,
        memberId: member.id,
        assignedByUserId: caller.userId,
        status: AssignmentStatus.ACTIVE,
        notes: input.notes ?? null,
      },
      include: {
        member: { select: { id: true, memberCode: true, fullName: true, status: true } },
        trainer: { select: { id: true, employeeCode: true, fullName: true, specialty: true } },
      },
    });

    await tx.member.update({
      where: { id: member.id },
      data: { assignedTrainerId: trainer.id },
    });

    await tx.memberActivity.create({
      data: {
        organizationId: caller.organizationId,
        branchId,
        memberId: member.id,
        actorUserId: caller.userId,
        type: "TRAINER_ASSIGNED",
        title: "Trainer assigned",
        description: `Assigned trainer ${trainer.fullName} (${trainer.specialty})`,
        metadata: { trainerId: trainer.id, assignmentId: assignment.id },
      },
    });

    return assignment;
  });

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "TRAINER_MEMBER_ASSIGNED",
    targetType: "TrainerAssignment",
    targetId: result.id,
    metadata: { trainerId: trainer.id, memberId: input.memberId },
    ipAddress,
  });

  return result;
}

export async function removeMemberFromTrainer(
  caller: AuthenticatedContext,
  trainerId: string,
  input: RemoveMemberTrainerInput,
  ipAddress?: string
) {
  const trainer = await getAuthorizedTrainerOrThrow(caller, trainerId);

  const active = await prisma.trainerAssignment.findFirst({
    where: {
      organizationId: caller.organizationId,
      trainerId: trainer.id,
      memberId: input.memberId,
      status: AssignmentStatus.ACTIVE,
    },
  });
  if (!active) {
    throw new AppError("Active assignment between this trainer and member was not found", 404);
  }

  const now = new Date();
  await prisma.$transaction([
    prisma.trainerAssignment.update({
      where: { id: active.id },
      data: {
        status: AssignmentStatus.CANCELLED,
        unassignedAt: now,
        ...(input.reason ? { notes: input.reason } : {}),
      },
    }),
    prisma.member.updateMany({
      where: { id: input.memberId, organizationId: caller.organizationId, assignedTrainerId: trainer.id },
      data: { assignedTrainerId: null },
    }),
  ]);

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "TRAINER_MEMBER_REMOVED",
    targetType: "TrainerAssignment",
    targetId: active.id,
    metadata: { trainerId: trainer.id, memberId: input.memberId, reason: input.reason },
    ipAddress,
  });

  return { removed: true, assignmentId: active.id };
}

export async function listTrainerMembers(caller: AuthenticatedContext, trainerId: string) {
  await getAuthorizedTrainerOrThrow(caller, trainerId);
  return prisma.trainerAssignment.findMany({
    where: {
      organizationId: caller.organizationId,
      trainerId,
      status: AssignmentStatus.ACTIVE,
    },
    include: {
      member: {
        select: {
          id: true,
          memberCode: true,
          fullName: true,
          phone: true,
          email: true,
          status: true,
          fitnessGoal: true,
        },
      },
      branch: { select: { id: true, name: true } },
    },
    orderBy: { assignedAt: "desc" },
  });
}

// -----------------------------------------------------------------------------
// TRAINER AVAILABILITY SLOTS & SCHEDULE
// -----------------------------------------------------------------------------

function timesOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  return aStart < bEnd && aEnd > bStart;
}

export async function createTrainerAvailabilitySlot(
  caller: AuthenticatedContext,
  trainerId: string,
  input: CreateAvailabilitySlotInput,
  ipAddress?: string
) {
  const trainer = await getAuthorizedTrainerOrThrow(caller, trainerId);
  if (!caller.allBranchesAccess && !caller.branchIds.includes(input.branchId)) {
    throw new AppError("Forbidden: you do not have access to this branch", 403);
  }
  const branch = await prisma.branch.findFirst({
    where: { id: input.branchId, organizationId: caller.organizationId, deletedAt: null },
    select: { id: true },
  });
  if (!branch) throw new AppError("Branch not found in your organization", 404);

  const created = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"trainer-avail:" + trainer.id}))`;

    const existingSlots = await tx.trainerAvailability.findMany({
      where: {
        organizationId: caller.organizationId,
        trainerId: trainer.id,
        dayOfWeek: input.dayOfWeek,
        isActive: true,
      },
    });
    for (const slot of existingSlots) {
      if (timesOverlap(input.startTime, input.endTime, slot.startTime, slot.endTime)) {
        throw new AppError(
          `Overlapping availability slot (${slot.startTime}-${slot.endTime}) already exists for day ${input.dayOfWeek}`,
          409
        );
      }
    }

    return tx.trainerAvailability.create({
      data: {
        organizationId: caller.organizationId,
        trainerId: trainer.id,
        branchId: input.branchId,
        dayOfWeek: input.dayOfWeek,
        startTime: input.startTime,
        endTime: input.endTime,
        breakStartTime: input.breakStartTime ?? null,
        breakEndTime: input.breakEndTime ?? null,
        sessionDurationMin: input.sessionDurationMin,
        unavailableDates: input.unavailableDates,
        isActive: input.isActive,
      },
      include: { branch: { select: { id: true, code: true, name: true } } },
    });
  });

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "TRAINER_AVAILABILITY_CREATED",
    targetType: "TrainerAvailability",
    targetId: created.id,
    ipAddress,
  });

  return created;
}

export async function listTrainerAvailability(caller: AuthenticatedContext, trainerId: string) {
  await getAuthorizedTrainerOrThrow(caller, trainerId);
  return prisma.trainerAvailability.findMany({
    where: { organizationId: caller.organizationId, trainerId },
    include: { branch: { select: { id: true, code: true, name: true } } },
    orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }],
  });
}

export async function updateTrainerAvailabilitySlot(
  caller: AuthenticatedContext,
  trainerId: string,
  slotId: string,
  input: UpdateAvailabilitySlotInput
) {
  await getAuthorizedTrainerOrThrow(caller, trainerId);
  const existing = await prisma.trainerAvailability.findFirst({
    where: { id: slotId, trainerId, organizationId: caller.organizationId },
  });
  if (!existing) throw new AppError("Availability slot not found", 404);

  const nextDay = input.dayOfWeek ?? existing.dayOfWeek;
  const nextStart = input.startTime ?? existing.startTime;
  const nextEnd = input.endTime ?? existing.endTime;
  if (nextEnd <= nextStart) {
    throw new AppError("endTime must be later than startTime", 422);
  }

  const others = await prisma.trainerAvailability.findMany({
    where: {
      organizationId: caller.organizationId,
      trainerId,
      dayOfWeek: nextDay,
      isActive: true,
      id: { not: slotId },
    },
  });
  for (const s of others) {
    if (timesOverlap(nextStart, nextEnd, s.startTime, s.endTime)) {
      throw new AppError(`Updated window overlaps with slot ${s.startTime}-${s.endTime}`, 409);
    }
  }

  return prisma.trainerAvailability.update({
    where: { id: existing.id },
    data: {
      ...(input.branchId !== undefined ? { branchId: input.branchId } : {}),
      ...(input.dayOfWeek !== undefined ? { dayOfWeek: input.dayOfWeek } : {}),
      ...(input.startTime !== undefined ? { startTime: input.startTime } : {}),
      ...(input.endTime !== undefined ? { endTime: input.endTime } : {}),
      ...(input.breakStartTime !== undefined ? { breakStartTime: input.breakStartTime } : {}),
      ...(input.breakEndTime !== undefined ? { breakEndTime: input.breakEndTime } : {}),
      ...(input.sessionDurationMin !== undefined
        ? { sessionDurationMin: input.sessionDurationMin }
        : {}),
      ...(input.unavailableDates !== undefined ? { unavailableDates: input.unavailableDates } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    },
    include: { branch: { select: { id: true, code: true, name: true } } },
  });
}

export async function deleteTrainerAvailabilitySlot(
  caller: AuthenticatedContext,
  trainerId: string,
  slotId: string
) {
  await getAuthorizedTrainerOrThrow(caller, trainerId);
  const existing = await prisma.trainerAvailability.findFirst({
    where: { id: slotId, trainerId, organizationId: caller.organizationId },
  });
  if (!existing) throw new AppError("Availability slot not found", 404);
  await prisma.trainerAvailability.delete({ where: { id: existing.id } });
  return { deleted: true, id: slotId };
}

export async function getTrainerSchedule(
  caller: AuthenticatedContext,
  trainerId: string,
  query: TrainerScheduleQuery
) {
  const trainer = await getAuthorizedTrainerOrThrow(caller, trainerId);
  const from = query.fromDate ? new Date(query.fromDate) : new Date(Date.now() - 24 * 60 * 60 * 1000);
  const to = query.toDate ? new Date(query.toDate) : new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);

  const [availabilitySlots, classSessions, trialSessions] = await Promise.all([
    prisma.trainerAvailability.findMany({
      where: {
        organizationId: caller.organizationId,
        trainerId,
        isActive: true,
        ...(query.branchId ? { branchId: query.branchId } : {}),
      },
      include: { branch: { select: { id: true, name: true } } },
      orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }],
    }),
    prisma.classSession.findMany({
      where: {
        organizationId: caller.organizationId,
        trainerId,
        startsAt: { gte: from, lte: to },
        status: { not: "CANCELLED" },
        ...(query.branchId ? { branchId: query.branchId } : {}),
      },
      include: {
        gymClass: { select: { id: true, title: true, category: true } },
        branch: { select: { id: true, name: true } },
      },
      orderBy: { startsAt: "asc" },
    }),
    prisma.leadTrial.findMany({
      where: {
        organizationId: caller.organizationId,
        trainerId,
        startTime: { gte: from, lte: to },
        status: { in: ["SCHEDULED", "CONFIRMED"] },
        ...(query.branchId ? { branchId: query.branchId } : {}),
      },
      include: {
        lead: { select: { id: true, fullName: true, phone: true } },
        branch: { select: { id: true, name: true } },
      },
      orderBy: { startTime: "asc" },
    }),
  ]);

  return {
    trainer: serializeTrainer(trainer, canViewStaffSalary(caller)),
    window: { from, to },
    availabilitySlots,
    classSessions,
    trialSessions,
  };
}

export async function getTrainerStats(caller: AuthenticatedContext, branchId?: string) {
  if (branchId && !caller.allBranchesAccess && !caller.branchIds.includes(branchId)) {
    throw new AppError("Forbidden: you do not have access to this branch", 403);
  }
  const branchWhere = branchId
    ? { branchId }
    : caller.allBranchesAccess
      ? {}
      : { branchId: { in: caller.branchIds } };

  const [totalTrainers, activeTrainers, activeAssignments, scheduledSessions] = await Promise.all([
    prisma.trainer.count({
      where: { organizationId: caller.organizationId, deletedAt: null, ...branchWhere },
    }),
    prisma.trainer.count({
      where: { organizationId: caller.organizationId, deletedAt: null, isActive: true, ...branchWhere },
    }),
    prisma.trainerAssignment.count({
      where: { organizationId: caller.organizationId, status: AssignmentStatus.ACTIVE, ...branchWhere },
    }),
    prisma.classSession.count({
      where: {
        organizationId: caller.organizationId,
        status: "SCHEDULED",
        startsAt: { gte: new Date() },
        ...branchWhere,
      },
    }),
  ]);

  return {
    totalTrainers,
    activeTrainers,
    activeMemberAssignments: activeAssignments,
    upcomingClassSessions: scheduledSessions,
  };
}

export async function getTrainerDashboard(caller: AuthenticatedContext, trainerId: string) {
  const trainer = await getAuthorizedTrainerOrThrow(caller, trainerId);
  const now = new Date();

  const [assignedMembers, upcomingSessions, completedSessions, workoutPlansAssigned, recentAssessments] =
    await Promise.all([
      prisma.trainerAssignment.findMany({
        where: { organizationId: caller.organizationId, trainerId, status: AssignmentStatus.ACTIVE },
        include: { member: { select: { id: true, memberCode: true, fullName: true, status: true } } },
        orderBy: { assignedAt: "desc" },
      }),
      prisma.classSession.findMany({
        where: {
          organizationId: caller.organizationId,
          trainerId,
          status: "SCHEDULED",
          startsAt: { gte: now },
        },
        include: {
          gymClass: { select: { id: true, title: true, category: true } },
          branch: { select: { id: true, name: true } },
        },
        orderBy: { startsAt: "asc" },
        take: 15,
      }),
      prisma.classSession.count({
        where: { organizationId: caller.organizationId, trainerId, status: "COMPLETED" },
      }),
      prisma.workoutPlanAssignment.count({
        where: { organizationId: caller.organizationId, trainerId, status: AssignmentStatus.ACTIVE },
      }),
      prisma.fitnessAssessment.findMany({
        where: { organizationId: caller.organizationId, trainerId },
        include: { member: { select: { id: true, memberCode: true, fullName: true } } },
        orderBy: { assessedAt: "desc" },
        take: 10,
      }),
    ]);

  return {
    trainer: serializeTrainer(trainer, canViewStaffSalary(caller)),
    assignedMembers: assignedMembers.map((a) => ({
      assignmentId: a.id,
      assignedAt: a.assignedAt,
      member: a.member,
    })),
    upcomingSessions,
    completedSessionsCount: completedSessions,
    workoutPlansAssignedCount: workoutPlansAssigned,
    recentAssessments,
    classSchedule: upcomingSessions,
  };
}
