import { EmploymentStatus, Prisma } from "@prisma/client";
import { prisma } from "../../config/database";
import { AuthenticatedContext } from "../../middleware/tenantContext";
import { recordAuditLog } from "../../services/audit.service";
import { AppError } from "../../utils/apiResponse";
import { generateNextDocumentNumber } from "../billing/sequence.service";
import { SYSTEM_ROLE_SLUGS } from "../rbac/permissions";
import {
  CreateStaffInput,
  DeactivateStaffInput,
  ListStaffQuery,
  UpdateStaffInput,
} from "./staff.validation";

export function canViewStaffSalary(caller: AuthenticatedContext): boolean {
  return (
    caller.roles.includes(SYSTEM_ROLE_SLUGS.SUPER_ADMIN) ||
    caller.roles.includes(SYSTEM_ROLE_SLUGS.GYM_OWNER) ||
    caller.permissions.includes("staff.salary.view")
  );
}

function serializeStaff(
  s: {
    id: string;
    organizationId: string;
    branchId: string;
    userId: string | null;
    employeeCode: string;
    fullName: string;
    designation: string;
    department: string;
    employmentType: string;
    employmentStatus: EmploymentStatus;
    phone: string;
    email: string;
    address: string | null;
    profileImageUrl: string | null;
    branchIds: string[];
    baseSalaryInr: Prisma.Decimal;
    allowancesInr: Prisma.Decimal;
    salaryNotes: string | null;
    emergencyContactName: string | null;
    emergencyContactPhone: string | null;
    emergencyContactRelation: string | null;
    notes: string | null;
    joinDate: Date;
    isActive: boolean;
    deactivatedAt: Date | null;
    deactivationReason: string | null;
    createdAt: Date;
    updatedAt: Date;
    branch?: { id: string; code: string; name: string };
    trainer?: { id: string; employeeCode: string; specialty: string; status: string } | null;
  },
  includeSalary: boolean
) {
  return {
    id: s.id,
    organizationId: s.organizationId,
    branchId: s.branchId,
    branch: s.branch,
    userId: s.userId,
    employeeId: s.employeeCode,
    employeeCode: s.employeeCode,
    fullName: s.fullName,
    jobTitle: s.designation,
    designation: s.designation,
    department: s.department,
    employmentType: s.employmentType,
    employmentStatus: s.employmentStatus,
    phone: s.phone,
    email: s.email,
    address: s.address,
    profileImageUrl: s.profileImageUrl,
    branchIds: s.branchIds.length > 0 ? s.branchIds : [s.branchId],
    ...(includeSalary
      ? {
          baseSalaryInr: Number(s.baseSalaryInr),
          allowancesInr: Number(s.allowancesInr),
          totalMonthlySalaryInr: Number(s.baseSalaryInr) + Number(s.allowancesInr),
          salaryNotes: s.salaryNotes,
        }
      : {
          salaryRestricted: true,
        }),
    emergencyContactName: s.emergencyContactName,
    emergencyContactPhone: s.emergencyContactPhone,
    emergencyContactRelation: s.emergencyContactRelation,
    notes: s.notes,
    joinDate: s.joinDate,
    isActive: s.isActive,
    deactivatedAt: s.deactivatedAt,
    deactivationReason: s.deactivationReason,
    trainer: s.trainer ?? null,
    createdAt: s.createdAt,
    updatedAt: s.updatedAt,
  };
}

const STAFF_INCLUDE = {
  branch: { select: { id: true, code: true, name: true } },
  trainer: { select: { id: true, employeeCode: true, specialty: true, status: true } },
} as const;

async function getAuthorizedStaffOrThrow(caller: AuthenticatedContext, staffId: string) {
  const staff = await prisma.staff.findFirst({
    where: { id: staffId, organizationId: caller.organizationId, deletedAt: null },
    include: STAFF_INCLUDE,
  });
  if (!staff) throw new AppError("Staff record not found", 404);
  const assignedBranches = staff.branchIds.length > 0 ? staff.branchIds : [staff.branchId];
  if (
    !caller.allBranchesAccess &&
    !assignedBranches.some((bid) => caller.branchIds.includes(bid))
  ) {
    throw new AppError("Forbidden: staff member belongs to an unassigned branch", 403);
  }
  return staff;
}

export async function createStaffMember(
  caller: AuthenticatedContext,
  input: CreateStaffInput,
  ipAddress?: string
) {
  if (!caller.allBranchesAccess && !caller.branchIds.includes(input.branchId)) {
    throw new AppError("Forbidden: you do not have access to this branch", 403);
  }

  const branchSet = Array.from(new Set([input.branchId, ...input.branchIds]));
  if (!caller.allBranchesAccess && !branchSet.every((b) => caller.branchIds.includes(b))) {
    throw new AppError("Forbidden: one or more branchIds are outside your branch access", 403);
  }

  const branches = await prisma.branch.findMany({
    where: { organizationId: caller.organizationId, id: { in: branchSet }, deletedAt: null },
    select: { id: true },
  });
  if (branches.length !== branchSet.length) {
    throw new AppError("One or more specified branches do not exist in your organization", 404);
  }

  if (input.userId) {
    const user = await prisma.user.findFirst({
      where: { id: input.userId, organizationId: caller.organizationId, deletedAt: null },
      select: { id: true },
    });
    if (!user) throw new AppError("Linked user account not found in your organization", 404);
  }

  const allowSalarySet = canViewStaffSalary(caller);
  if ((input.baseSalaryInr > 0 || input.allowancesInr > 0 || input.salaryNotes) && !allowSalarySet) {
    throw new AppError("Forbidden: missing permission staff.salary.view to set salary details", 403);
  }

  const created = await prisma.$transaction(async (tx) => {
    const employeeCode =
      input.employeeCode?.trim() ||
      (await generateNextDocumentNumber(tx, {
        organizationId: caller.organizationId,
        prefix: "EMP",
      }));

    const dupCode = await tx.staff.findFirst({
      where: { organizationId: caller.organizationId, employeeCode },
      select: { id: true },
    });
    if (dupCode) {
      throw new AppError(`Employee ID "${employeeCode}" already exists in your organization`, 409);
    }

    const staff = await tx.staff.create({
      data: {
        organizationId: caller.organizationId,
        branchId: input.branchId,
        branchIds: branchSet,
        userId: input.userId ?? null,
        employeeCode,
        fullName: input.fullName,
        email: input.email,
        phone: input.phone,
        address: input.address ?? null,
        profileImageUrl: input.profileImageUrl ?? null,
        designation: input.designation,
        department: input.department,
        employmentType: input.employmentType,
        employmentStatus: input.employmentStatus,
        isActive: input.employmentStatus === "ACTIVE" || input.employmentStatus === "PROBATION",
        joinDate: input.joinDate ? new Date(input.joinDate) : new Date(),
        baseSalaryInr: allowSalarySet ? input.baseSalaryInr : 0,
        allowancesInr: allowSalarySet ? input.allowancesInr : 0,
        salaryNotes: allowSalarySet ? (input.salaryNotes ?? null) : null,
        emergencyContactName: input.emergencyContactName ?? null,
        emergencyContactPhone: input.emergencyContactPhone ?? null,
        emergencyContactRelation: input.emergencyContactRelation ?? null,
        notes: input.notes ?? null,
      },
      include: STAFF_INCLUDE,
    });

    await tx.staffActivity.create({
      data: {
        organizationId: caller.organizationId,
        staffId: staff.id,
        actorUserId: caller.userId,
        type: "STAFF_CREATED",
        description: `Created staff profile ${staff.fullName} (${staff.employeeCode}, ${staff.department})`,
        metadata: { branchIds: branchSet, designation: staff.designation },
      },
    });

    return staff;
  });

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "STAFF_CREATED",
    targetType: "Staff",
    targetId: created.id,
    metadata: { employeeCode: created.employeeCode, department: created.department },
    ipAddress,
  });

  return serializeStaff(created, allowSalarySet);
}

export async function listStaff(caller: AuthenticatedContext, query: ListStaffQuery) {
  if (query.branchId && !caller.allBranchesAccess && !caller.branchIds.includes(query.branchId)) {
    throw new AppError("Forbidden: you do not have access to this branch", 403);
  }

  const branchClause: Prisma.StaffWhereInput = query.branchId
    ? { OR: [{ branchId: query.branchId }, { branchIds: { has: query.branchId } }] }
    : caller.allBranchesAccess
      ? {}
      : { OR: [{ branchId: { in: caller.branchIds } }, { branchIds: { hasSome: caller.branchIds } }] };

  const filters: Prisma.StaffWhereInput[] = [];
  if (Object.keys(branchClause).length > 0) filters.push(branchClause);
  if (query.q) {
    filters.push({
      OR: [
        { fullName: { contains: query.q, mode: "insensitive" } },
        { employeeCode: { contains: query.q, mode: "insensitive" } },
        { email: { contains: query.q, mode: "insensitive" } },
        { phone: { contains: query.q, mode: "insensitive" } },
        { designation: { contains: query.q, mode: "insensitive" } },
      ],
    });
  }

  const where: Prisma.StaffWhereInput = {
    organizationId: caller.organizationId,
    deletedAt: null,
    ...(filters.length > 0 ? { AND: filters } : {}),
    ...(query.department ? { department: query.department } : {}),
    ...(query.employmentStatus ? { employmentStatus: query.employmentStatus } : {}),
    ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
  };

  const skip = (query.page - 1) * query.limit;
  const includeSalary = canViewStaffSalary(caller);
  const [total, items] = await Promise.all([
    prisma.staff.count({ where }),
    prisma.staff.findMany({
      where,
      include: STAFF_INCLUDE,
      orderBy: { createdAt: "desc" },
      skip,
      take: query.limit,
    }),
  ]);

  return {
    items: items.map((s) => serializeStaff(s, includeSalary)),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function getStaffById(caller: AuthenticatedContext, staffId: string) {
  const staff = await getAuthorizedStaffOrThrow(caller, staffId);
  return serializeStaff(staff, canViewStaffSalary(caller));
}

export async function updateStaffMember(
  caller: AuthenticatedContext,
  staffId: string,
  input: UpdateStaffInput,
  ipAddress?: string
) {
  const existing = await getAuthorizedStaffOrThrow(caller, staffId);

  const includeSalary = canViewStaffSalary(caller);
  if (
    (input.baseSalaryInr !== undefined ||
      input.allowancesInr !== undefined ||
      input.salaryNotes !== undefined) &&
    !includeSalary
  ) {
    throw new AppError("Forbidden: missing permission staff.salary.view to update salary fields", 403);
  }

  let nextBranches: string[] | undefined;
  if (input.branchId || input.branchIds) {
    const primary = input.branchId ?? existing.branchId;
    const list = input.branchIds ?? existing.branchIds;
    nextBranches = Array.from(new Set([primary, ...list]));
    if (!caller.allBranchesAccess && !nextBranches.every((b) => caller.branchIds.includes(b))) {
      throw new AppError("Forbidden: target branches include an unassigned branch", 403);
    }
    const count = await prisma.branch.count({
      where: { organizationId: caller.organizationId, id: { in: nextBranches }, deletedAt: null },
    });
    if (count !== nextBranches.length) {
      throw new AppError("One or more specified branches do not exist in your organization", 404);
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    const saved = await tx.staff.update({
      where: { id: existing.id },
      data: {
        ...(input.branchId !== undefined ? { branchId: input.branchId } : {}),
        ...(nextBranches ? { branchIds: nextBranches } : {}),
        ...(input.userId !== undefined ? { userId: input.userId } : {}),
        ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
        ...(input.email !== undefined ? { email: input.email } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        ...(input.address !== undefined ? { address: input.address } : {}),
        ...(input.profileImageUrl !== undefined ? { profileImageUrl: input.profileImageUrl } : {}),
        ...(input.designation !== undefined ? { designation: input.designation } : {}),
        ...(input.department !== undefined ? { department: input.department } : {}),
        ...(input.employmentType !== undefined ? { employmentType: input.employmentType } : {}),
        ...(input.employmentStatus !== undefined ? { employmentStatus: input.employmentStatus } : {}),
        ...(input.baseSalaryInr !== undefined ? { baseSalaryInr: input.baseSalaryInr } : {}),
        ...(input.allowancesInr !== undefined ? { allowancesInr: input.allowancesInr } : {}),
        ...(input.salaryNotes !== undefined ? { salaryNotes: input.salaryNotes } : {}),
        ...(input.emergencyContactName !== undefined
          ? { emergencyContactName: input.emergencyContactName }
          : {}),
        ...(input.emergencyContactPhone !== undefined
          ? { emergencyContactPhone: input.emergencyContactPhone }
          : {}),
        ...(input.emergencyContactRelation !== undefined
          ? { emergencyContactRelation: input.emergencyContactRelation }
          : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
      },
      include: STAFF_INCLUDE,
    });

    await tx.staffActivity.create({
      data: {
        organizationId: caller.organizationId,
        staffId: saved.id,
        actorUserId: caller.userId,
        type: "STAFF_UPDATED",
        description: `Updated staff profile fields (${Object.keys(input).join(", ")})`,
      },
    });

    return saved;
  });

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "STAFF_UPDATED",
    targetType: "Staff",
    targetId: updated.id,
    metadata: { fields: Object.keys(input) },
    ipAddress,
  });

  return serializeStaff(updated, includeSalary);
}

export async function activateStaffMember(
  caller: AuthenticatedContext,
  staffId: string,
  ipAddress?: string
) {
  const existing = await getAuthorizedStaffOrThrow(caller, staffId);

  const updated = await prisma.$transaction(async (tx) => {
    const saved = await tx.staff.update({
      where: { id: existing.id },
      data: {
        isActive: true,
        employmentStatus: EmploymentStatus.ACTIVE,
        deactivatedAt: null,
        deactivationReason: null,
      },
      include: STAFF_INCLUDE,
    });

    await tx.staffActivity.create({
      data: {
        organizationId: caller.organizationId,
        staffId: saved.id,
        actorUserId: caller.userId,
        type: "STAFF_ACTIVATED",
        description: `${saved.fullName} re-activated to ACTIVE status`,
      },
    });
    return saved;
  });

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "STAFF_ACTIVATED",
    targetType: "Staff",
    targetId: updated.id,
    ipAddress,
  });

  return serializeStaff(updated, canViewStaffSalary(caller));
}

export async function deactivateStaffMember(
  caller: AuthenticatedContext,
  staffId: string,
  input: DeactivateStaffInput,
  ipAddress?: string
) {
  const existing = await getAuthorizedStaffOrThrow(caller, staffId);
  const now = new Date();

  const updated = await prisma.$transaction(async (tx) => {
    const saved = await tx.staff.update({
      where: { id: existing.id },
      data: {
        isActive: false,
        employmentStatus: input.employmentStatus,
        deactivatedAt: now,
        deactivationReason: input.reason,
      },
      include: STAFF_INCLUDE,
    });

    await tx.staffActivity.create({
      data: {
        organizationId: caller.organizationId,
        staffId: saved.id,
        actorUserId: caller.userId,
        type: "STAFF_DEACTIVATED",
        description: `Deactivated (${input.employmentStatus}): ${input.reason}`,
        metadata: { reason: input.reason, employmentStatus: input.employmentStatus },
      },
    });
    return saved;
  });

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "STAFF_DEACTIVATED",
    targetType: "Staff",
    targetId: updated.id,
    metadata: { reason: input.reason, employmentStatus: input.employmentStatus },
    ipAddress,
  });

  return serializeStaff(updated, canViewStaffSalary(caller));
}

export async function getStaffActivity(
  caller: AuthenticatedContext,
  staffId: string,
  page = 1,
  limit = 30
) {
  await getAuthorizedStaffOrThrow(caller, staffId);
  const skip = (page - 1) * limit;
  const where = { organizationId: caller.organizationId, staffId };
  const [total, items] = await Promise.all([
    prisma.staffActivity.count({ where }),
    prisma.staffActivity.findMany({
      where,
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

export async function getStaffDashboard(caller: AuthenticatedContext, branchId?: string) {
  if (branchId && !caller.allBranchesAccess && !caller.branchIds.includes(branchId)) {
    throw new AppError("Forbidden: you do not have access to this branch", 403);
  }

  const branchWhere = branchId
    ? { branchId }
    : caller.allBranchesAccess
      ? {}
      : { branchId: { in: caller.branchIds } };

  const now = new Date();
  const nextWeek = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

  const [
    totalStaff,
    activeStaff,
    totalTrainers,
    trainersList,
    upcomingSessions,
    availabilitySlots,
    branchGroups,
    branches,
  ] = await Promise.all([
    prisma.staff.count({ where: { organizationId: caller.organizationId, deletedAt: null, ...branchWhere } }),
    prisma.staff.count({
      where: { organizationId: caller.organizationId, deletedAt: null, isActive: true, ...branchWhere },
    }),
    prisma.trainer.count({
      where: { organizationId: caller.organizationId, deletedAt: null, ...branchWhere },
    }),
    prisma.trainer.findMany({
      where: { organizationId: caller.organizationId, deletedAt: null, ...branchWhere },
      select: {
        id: true,
        fullName: true,
        specialty: true,
        status: true,
        _count: {
          select: {
            assignments: { where: { status: "ACTIVE" } },
            classSessions: { where: { status: "SCHEDULED", startsAt: { gte: now } } },
          },
        },
      },
      orderBy: { fullName: "asc" },
    }),
    prisma.classSession.findMany({
      where: {
        organizationId: caller.organizationId,
        ...branchWhere,
        status: "SCHEDULED",
        startsAt: { gte: now, lte: nextWeek },
      },
      include: {
        gymClass: { select: { id: true, title: true, category: true } },
        trainer: { select: { id: true, fullName: true } },
        branch: { select: { id: true, name: true } },
      },
      orderBy: { startsAt: "asc" },
      take: 20,
    }),
    prisma.trainerAvailability.findMany({
      where: {
        organizationId: caller.organizationId,
        ...branchWhere,
        isActive: true,
      },
      include: {
        trainer: { select: { id: true, fullName: true } },
        branch: { select: { id: true, name: true } },
      },
      orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }],
    }),
    prisma.staff.groupBy({
      by: ["branchId", "isActive"],
      where: { organizationId: caller.organizationId, deletedAt: null, ...branchWhere },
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

  const branchMap = new Map(branches.map((b) => [b.id, b]));
  const branchDistMap = new Map<
    string,
    { branchId: string; branchName: string; totalStaff: number; activeStaff: number }
  >();
  for (const row of branchGroups) {
    const curr = branchDistMap.get(row.branchId) ?? {
      branchId: row.branchId,
      branchName: branchMap.get(row.branchId)?.name ?? "Unknown",
      totalStaff: 0,
      activeStaff: 0,
    };
    curr.totalStaff += row._count._all;
    if (row.isActive) curr.activeStaff += row._count._all;
    branchDistMap.set(row.branchId, curr);
  }

  return {
    totalStaff,
    activeStaff,
    totalTrainers,
    trainerAssignedMembers: trainersList.map((t) => ({
      trainerId: t.id,
      fullName: t.fullName,
      specialty: t.specialty,
      status: t.status,
      assignedMembersCount: t._count.assignments,
      upcomingSessionsCount: t._count.classSessions,
    })),
    upcomingSessions,
    trainerAvailability: availabilitySlots,
    staffDistributionByBranch: Array.from(branchDistMap.values()),
  };
}
