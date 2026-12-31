import { MemberNoteCategory, MemberStatus, Prisma } from "@prisma/client";
import { prisma } from "../../config/database";
import { recordAuditLog } from "../../services/audit.service";
import { AuthenticatedContext } from "../../middleware/tenantContext";
import { AppError } from "../../utils/apiResponse";
import { safeEmitAutomationEvent } from "../automations/automations.service";
import { recordMemberRegistrationConsentIfAllowed } from "../whatsapp/whatsapp.service";
import { invalidateOrgAnalyticsCache } from "../../utils/cache";
import { assertOrganizationCapacity } from "../saas/entitlements.service";
import { getZonedDateParts, zonedStartOfDayUtc } from "../memberships/membership.utils";
import {
  assertNoDuplicateActiveMember,
  canViewSensitiveMemberData,
  generateNextMemberCode,
  resolveTrainerScopeId,
  serializeMember,
  splitFullName,
} from "./members.utils";
import {
  CreateMemberInput,
  CreateMemberNoteInput,
  SearchMembersQuery,
  UpdateMemberInput,
  UpdateMemberNoteInput,
} from "./members.validation";

async function getAuthorizedMemberOrThrow(
  caller: AuthenticatedContext,
  memberId: string,
  includeArchived = false
) {
  const trainerScopeId = await resolveTrainerScopeId(caller);

  const member = await prisma.member.findFirst({
    where: {
      id: memberId,
      organizationId: caller.organizationId,
      ...(includeArchived ? {} : { deletedAt: null }),
    },
    include: {
      branch: { select: { id: true, name: true, code: true } },
      assignedTrainer: {
        select: { id: true, fullName: true, specialty: true, employeeCode: true },
      },
    },
  });

  if (!member) {
    throw new AppError("Member not found", 404);
  }

  if (!caller.allBranchesAccess && !caller.branchIds.includes(member.branchId)) {
    throw new AppError("Forbidden: member belongs to an unassigned branch", 403);
  }

  if (trainerScopeId && member.assignedTrainerId !== trainerScopeId) {
    throw new AppError("Forbidden: trainer can only access assigned members", 403);
  }

  return member;
}

export async function createMember(
  caller: AuthenticatedContext,
  input: CreateMemberInput,
  ipAddress?: string
) {
  if (!caller.allBranchesAccess && !caller.branchIds.includes(input.branchId)) {
    throw new AppError("Forbidden: you do not have access to this branch", 403);
  }

  const [org, branch] = await Promise.all([
    prisma.organization.findFirst({
      where: { id: caller.organizationId, deletedAt: null },
      select: {
        id: true,
        enforceUniqueMemberPhone: true,
        enforceUniqueMemberEmail: true,
      },
    }),
    prisma.branch.findFirst({
      where: { id: input.branchId, organizationId: caller.organizationId, deletedAt: null },
      select: { id: true, name: true },
    }),
  ]);

  if (!org) throw new AppError("Organization not found", 404);
  if (!branch) throw new AppError("Branch not found in your organization", 404);

  if (input.assignedTrainerId) {
    const trainer = await prisma.trainer.findFirst({
      where: { id: input.assignedTrainerId, organizationId: caller.organizationId, deletedAt: null },
      select: { id: true },
    });
    if (!trainer) {
      throw new AppError("Assigned trainer not found in your organization", 404);
    }
  }

  const names = splitFullName(input.fullName, input.firstName, input.lastName);
  const addressLine = input.address ?? input.addressLine ?? null;
  const emergencySummary =
    input.emergencyContact ??
    ([input.emergencyContactName, input.emergencyContactPhone].filter(Boolean).join(" • ") ||
      null);

  const canSensitive = canViewSensitiveMemberData(caller);

  const created = await prisma.$transaction(
    async (tx) => {
      await assertOrganizationCapacity(tx, caller.organizationId, "maxMembers");
      await assertNoDuplicateActiveMember(tx, {
        organizationId: caller.organizationId,
        phone: input.phone,
        email: input.email ?? null,
        enforcePhone: org.enforceUniqueMemberPhone,
        enforceEmail: org.enforceUniqueMemberEmail,
      });

      const memberCode = input.memberCode ?? (await generateNextMemberCode(tx, caller.organizationId));
      if (input.memberCode) {
        const dupCode = await tx.member.findUnique({
          where: {
            organizationId_memberCode: { organizationId: caller.organizationId, memberCode },
          },
          select: { id: true },
        });
        if (dupCode) {
          throw new AppError(`Member ID '${memberCode}' already exists in your organization`, 409);
        }
      }

      const member = await tx.member.create({
        data: {
          organizationId: caller.organizationId,
          branchId: input.branchId,
          assignedTrainerId: input.assignedTrainerId ?? null,
          memberCode,
          firstName: names.firstName,
          lastName: names.lastName,
          fullName: names.fullName,
          avatarUrl: input.avatarUrl ?? null,
          dateOfBirth: input.dateOfBirth ? new Date(input.dateOfBirth) : null,
          gender: input.gender,
          email: input.email ?? null,
          phone: input.phone,
          address: addressLine,
          city: input.city ?? null,
          state: input.state ?? null,
          country: input.country ?? "India",
          postalCode: input.postalCode ?? null,
          emergencyContact: emergencySummary,
          emergencyContactName: input.emergencyContactName ?? null,
          emergencyContactRelation: input.emergencyContactRelation ?? null,
          emergencyContactPhone: input.emergencyContactPhone ?? null,
          fitnessGoal: input.fitnessGoal ?? null,
          medicalNotes: canSensitive ? (input.medicalNotes ?? null) : null,
          notes: input.notes ?? null,
          tags: input.tags,
          source: input.source,
          status: input.status,
          joinDate: input.joinDate ? new Date(input.joinDate) : new Date(),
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
          branchId: input.branchId,
          memberId: member.id,
          actorUserId: caller.userId,
          type: "MEMBER_CREATED",
          title: "Member registered",
          description: `Registered member ${member.fullName} (${member.memberCode}) at ${branch.name}`,
          metadata: { source: member.source },
        },
      });

      return member;
    },
    { timeout: 20000, maxWait: 10000 }
  );

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "MEMBER_CREATED",
    targetType: "Member",
    targetId: created.id,
    metadata: { memberCode: created.memberCode, branchId: created.branchId },
    ipAddress,
  });

  if (input.whatsappOptIn !== false && created.phone) {
    await recordMemberRegistrationConsentIfAllowed({
      organizationId: caller.organizationId,
      memberId: created.id,
      phone: created.phone,
      promotionalOptIn: input.whatsappPromotionalOptIn,
    }).catch(() => undefined);
  }

  await safeEmitAutomationEvent({
    organizationId: caller.organizationId,
    branchId: created.branchId,
    triggerEvent: "MEMBER_CREATED",
    memberId: created.id,
    dedupKeySuffix: created.id,
  });

  invalidateOrgAnalyticsCache(caller.organizationId);

  return serializeMember(created, canSensitive);
}

export async function searchMembers(
  caller: AuthenticatedContext,
  query: SearchMembersQuery
) {
  if (query.branchId && !caller.allBranchesAccess && !caller.branchIds.includes(query.branchId)) {
    throw new AppError("Forbidden: you do not have access to this branch", 403);
  }

  const trainerScopeId = await resolveTrainerScopeId(caller);
  const canSensitive = canViewSensitiveMemberData(caller);

  const andClauses: Prisma.MemberWhereInput[] = [];

  if (!query.includeArchived) {
    andClauses.push({ deletedAt: null, status: { not: "ARCHIVED" } });
  }

  if (query.branchId) {
    andClauses.push({ branchId: query.branchId });
  } else if (!caller.allBranchesAccess) {
    andClauses.push({ branchId: { in: caller.branchIds } });
  }

  if (trainerScopeId) {
    andClauses.push({ assignedTrainerId: trainerScopeId });
  } else if (query.trainerId) {
    andClauses.push({ assignedTrainerId: query.trainerId });
  }

  const searchTerm = query.q || query.name;
  if (searchTerm) {
    andClauses.push({
      OR: [
        { fullName: { contains: searchTerm, mode: "insensitive" } },
        { firstName: { contains: searchTerm, mode: "insensitive" } },
        { lastName: { contains: searchTerm, mode: "insensitive" } },
        { memberCode: { contains: searchTerm, mode: "insensitive" } },
        { phone: { contains: searchTerm, mode: "insensitive" } },
        { email: { contains: searchTerm, mode: "insensitive" } },
      ],
    });
  }

  if (query.phone) {
    andClauses.push({ phone: { contains: query.phone, mode: "insensitive" } });
  }
  if (query.email) {
    andClauses.push({ email: { contains: query.email, mode: "insensitive" } });
  }
  const memberCodeFilter = query.memberCode || query.memberId;
  if (memberCodeFilter) {
    andClauses.push({ memberCode: { contains: memberCodeFilter, mode: "insensitive" } });
  }
  if (query.status) {
    andClauses.push({ status: query.status });
  }
  if (query.gender) {
    andClauses.push({ gender: query.gender });
  }
  if (query.registeredFrom || query.registeredTo) {
    andClauses.push({
      joinDate: {
        ...(query.registeredFrom ? { gte: new Date(query.registeredFrom) } : {}),
        ...(query.registeredTo ? { lte: new Date(query.registeredTo) } : {}),
      },
    });
  }
  if (query.membershipStatus) {
    andClauses.push({
      memberships: { some: { status: query.membershipStatus } },
    });
  }
  if (query.tags) {
    const tagList = (Array.isArray(query.tags) ? query.tags : query.tags.split(","))
      .map((t) => t.trim())
      .filter(Boolean);
    if (tagList.length > 0) {
      andClauses.push({ tags: { hasSome: tagList } });
    }
  }

  const where: Prisma.MemberWhereInput = {
    organizationId: caller.organizationId,
    AND: andClauses,
  };

  const skip = (query.page - 1) * query.limit;

  const [total, items] = await Promise.all([
    prisma.member.count({ where }),
    prisma.member.findMany({
      where,
      include: {
        branch: { select: { id: true, name: true, code: true } },
        assignedTrainer: {
          select: { id: true, fullName: true, specialty: true, employeeCode: true },
        },
        memberships: {
          orderBy: { startDate: "desc" },
          take: 1,
          include: {
            membershipPlan: { select: { id: true, code: true, name: true } },
          },
        },
      },
      orderBy: { [query.sortBy]: query.sortOrder },
      skip,
      take: query.limit,
    }),
  ]);

  const memberIds = items.map((m) => m.id);
  const [openInvoiceGroups, settledPaymentGroups, biometricEnrollments] = memberIds.length
    ? await Promise.all([
        prisma.invoice.groupBy({
          by: ["memberId"],
          where: {
            organizationId: caller.organizationId,
            memberId: { in: memberIds },
            status: { in: ["ISSUED", "PARTIALLY_PAID", "PENDING", "OVERDUE"] },
            balanceDueInr: { gt: 0 },
          },
          _sum: { balanceDueInr: true },
        }),
        prisma.payment.groupBy({
          by: ["memberId"],
          where: {
            organizationId: caller.organizationId,
            memberId: { in: memberIds },
            status: { in: ["SUCCESS", "PAID", "PARTIALLY_REFUNDED"] },
          },
          _sum: { amountInr: true, refundedAmountInr: true },
        }),
        prisma.biometricEnrollment.findMany({
          where: {
            organizationId: caller.organizationId,
            memberId: { in: memberIds },
            enrollmentStatus: "REGISTERED",
            isSimulated: false,
          },
          select: { memberId: true, enrollmentType: true },
        }),
      ])
    : [[], [], []];

  const bioByMember = new Map<string, { fp: number; face: boolean }>();
  for (const b of biometricEnrollments) {
    const entry = bioByMember.get(b.memberId) ?? { fp: 0, face: false };
    if (b.enrollmentType === "FINGERPRINT") entry.fp += 1;
    if (b.enrollmentType === "FACE_RECOGNITION") entry.face = true;
    bioByMember.set(b.memberId, entry);
  }

  const invoiceDueByMember = new Map<string, number>(
    openInvoiceGroups.map((g) => [g.memberId, Math.max(0, Number(g._sum.balanceDueInr ?? 0))])
  );
  const paidByMember = new Map<string, number>(
    settledPaymentGroups.map((g) => [
      g.memberId,
      Math.max(0, Number(g._sum.amountInr ?? 0) - Number(g._sum.refundedAmountInr ?? 0)),
    ])
  );

  const enrichedItems = items.map((m) => {
    const paidAmountInr = paidByMember.get(m.id) ?? 0;
    const invoiceDueInr = invoiceDueByMember.get(m.id) ?? 0;
    const activeMs = m.memberships[0];
    const uninvoicedDueInr =
      invoiceDueInr === 0 &&
      activeMs &&
      ["PENDING", "PARTIALLY_PAID", "OVERDUE"].includes(activeMs.paymentStatus) &&
      ["ACTIVE", "PENDING_PAYMENT", "FROZEN"].includes(activeMs.status)
        ? Math.max(0, Number(activeMs.finalAmountInr) - paidAmountInr)
        : 0;
    const dueAmountInr = Math.round((invoiceDueInr + uninvoicedDueInr) * 100) / 100;
    const enrichedMemberships = m.memberships.map((ms, idx) =>
      idx === 0 ? { ...ms, dueAmountInr, paidAmountInr } : ms
    );
    const bio = bioByMember.get(m.id);
    return {
      ...m,
      memberships: enrichedMemberships,
      pendingDueInr: dueAmountInr,
      totalPaidInr: paidAmountInr,
      biometricStatus: {
        photoRegistered: Boolean(m.avatarUrl),
        fingerprintRegistered: (bio?.fp ?? 0) > 0,
        fingerprintCount: bio?.fp ?? 0,
        faceRegistered: Boolean(bio?.face),
        consentGiven: Boolean(m.biometricConsentGiven),
      },
    };
  });

  return {
    items: enrichedItems.map((m) => serializeMember(m, canSensitive)),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function getMemberById(caller: AuthenticatedContext, memberId: string) {
  const member = await getAuthorizedMemberOrThrow(caller, memberId);
  const enrollments = await prisma.biometricEnrollment.findMany({
    where: {
      organizationId: caller.organizationId,
      memberId: member.id,
      enrollmentStatus: "REGISTERED",
      isSimulated: false,
    },
    select: { enrollmentType: true },
  });
  const fpCount = enrollments.filter((e) => e.enrollmentType === "FINGERPRINT").length;
  const faceReg = enrollments.some((e) => e.enrollmentType === "FACE_RECOGNITION");
  return serializeMember(
    {
      ...member,
      biometricStatus: {
        photoRegistered: Boolean(member.avatarUrl),
        fingerprintRegistered: fpCount > 0,
        fingerprintCount: fpCount,
        faceRegistered: faceReg,
        consentGiven: Boolean(member.biometricConsentGiven),
      },
    },
    canViewSensitiveMemberData(caller)
  );
}

export async function getMemberProfile(
  caller: AuthenticatedContext,
  memberId: string,
  page = 1,
  limit = 10
) {
  const member = await getAuthorizedMemberOrThrow(caller, memberId);
  const canSensitive = canViewSensitiveMemberData(caller);
  const skip = (page - 1) * limit;

  const [
    currentMembership,
    membershipTotal,
    memberships,
    paymentTotal,
    payments,
    attendanceTotal,
    attendance,
    bookingTotal,
    classBookings,
    assessmentTotal,
    fitnessAssessments,
    notesTotal,
    notes,
    activityTotal,
    activities,
    workoutPlans,
    dietPlans,
  ] = await Promise.all([
    prisma.membership.findFirst({
      where: {
        organizationId: caller.organizationId,
        memberId: member.id,
        status: { in: ["ACTIVE", "FROZEN", "PENDING_PAYMENT"] },
      },
      orderBy: { startDate: "desc" },
      include: {
        membershipPlan: true,
        branch: { select: { id: true, name: true, code: true } },
      },
    }),
    prisma.membership.count({ where: { organizationId: caller.organizationId, memberId: member.id } }),
    prisma.membership.findMany({
      where: { organizationId: caller.organizationId, memberId: member.id },
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
      include: {
        membershipPlan: { select: { id: true, code: true, name: true } },
        branch: { select: { id: true, name: true, code: true } },
        freezes: { orderBy: { createdAt: "desc" } },
        transfers: { orderBy: { transferDate: "desc" } },
      },
    }),
    prisma.payment.count({ where: { organizationId: caller.organizationId, memberId: member.id } }),
    prisma.payment.findMany({
      where: { organizationId: caller.organizationId, memberId: member.id },
      orderBy: { paidAt: "desc" },
      skip,
      take: limit,
    }),
    prisma.attendance.count({ where: { organizationId: caller.organizationId, memberId: member.id } }),
    prisma.attendance.findMany({
      where: { organizationId: caller.organizationId, memberId: member.id },
      orderBy: { checkInTime: "desc" },
      skip,
      take: limit,
      include: { branch: { select: { id: true, name: true } } },
    }),
    prisma.classBooking.count({ where: { organizationId: caller.organizationId, memberId: member.id } }),
    prisma.classBooking.findMany({
      where: { organizationId: caller.organizationId, memberId: member.id },
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
      include: {
        classSession: {
          include: { gymClass: { select: { id: true, title: true, category: true } } },
        },
      },
    }),
    prisma.fitnessAssessment.count({
      where: { organizationId: caller.organizationId, memberId: member.id },
    }),
    prisma.fitnessAssessment.findMany({
      where: { organizationId: caller.organizationId, memberId: member.id },
      orderBy: { assessedAt: "desc" },
      skip,
      take: limit,
      include: { trainer: { select: { id: true, fullName: true } } },
    }),
    prisma.memberNote.count({
      where: {
        organizationId: caller.organizationId,
        memberId: member.id,
        deletedAt: null,
        ...(canSensitive ? {} : { category: { not: "MEDICAL" } }),
      },
    }),
    prisma.memberNote.findMany({
      where: {
        organizationId: caller.organizationId,
        memberId: member.id,
        deletedAt: null,
        ...(canSensitive ? {} : { category: { not: "MEDICAL" } }),
      },
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
      include: { createdBy: { select: { id: true, fullName: true } } },
    }),
    prisma.memberActivity.count({
      where: { organizationId: caller.organizationId, memberId: member.id },
    }),
    prisma.memberActivity.findMany({
      where: { organizationId: caller.organizationId, memberId: member.id },
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
      include: { actor: { select: { id: true, fullName: true } } },
    }),
    prisma.workoutPlan.findMany({
      where: {
        organizationId: caller.organizationId,
        deletedAt: null,
        ...(member.fitnessGoal ? { goal: { contains: member.fitnessGoal, mode: "insensitive" } } : {}),
      },
      select: { id: true, name: true, goal: true, level: true, daysPerWeek: true, durationWeeks: true },
      take: 5,
    }),
    prisma.dietPlan.findMany({
      where: {
        organizationId: caller.organizationId,
        deletedAt: null,
        ...(member.fitnessGoal ? { goal: { contains: member.fitnessGoal, mode: "insensitive" } } : {}),
      },
      select: { id: true, name: true, goal: true, preference: true, calories: true },
      take: 5,
    }),
  ]);

  const toPagination = (total: number) => ({
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  });

  return {
    personalInformation: serializeMember(member, canSensitive),
    assignedTrainer: member.assignedTrainer,
    currentMembership,
    membershipHistory: {
      items: memberships,
      pagination: toPagination(membershipTotal),
    },
    paymentHistory: {
      items: payments,
      pagination: toPagination(paymentTotal),
    },
    attendanceHistory: {
      items: attendance,
      pagination: toPagination(attendanceTotal),
    },
    workoutPlans,
    dietPlans,
    classBookings: {
      items: classBookings,
      pagination: toPagination(bookingTotal),
    },
    fitnessAssessments: {
      items: fitnessAssessments,
      pagination: toPagination(assessmentTotal),
    },
    internalNotes: {
      items: notes,
      pagination: toPagination(notesTotal),
    },
    activityHistory: {
      items: activities,
      pagination: toPagination(activityTotal),
    },
  };
}

export async function updateMember(
  caller: AuthenticatedContext,
  memberId: string,
  input: UpdateMemberInput,
  ipAddress?: string
) {
  const existing = await getAuthorizedMemberOrThrow(caller, memberId);
  const canSensitive = canViewSensitiveMemberData(caller);

  if (input.medicalNotes !== undefined && !canSensitive) {
    throw new AppError("Forbidden: members.view_sensitive permission required to modify medical notes", 403);
  }

  if (input.branchId && !caller.allBranchesAccess && !caller.branchIds.includes(input.branchId)) {
    throw new AppError("Forbidden: you do not have access to the target branch", 403);
  }

  if (input.branchId) {
    const branch = await prisma.branch.findFirst({
      where: { id: input.branchId, organizationId: caller.organizationId, deletedAt: null },
      select: { id: true },
    });
    if (!branch) throw new AppError("Branch not found in your organization", 404);
  }

  if (input.assignedTrainerId) {
    const trainer = await prisma.trainer.findFirst({
      where: { id: input.assignedTrainerId, organizationId: caller.organizationId, deletedAt: null },
      select: { id: true },
    });
    if (!trainer) throw new AppError("Trainer not found in your organization", 404);
  }

  const org = await prisma.organization.findFirst({
    where: { id: caller.organizationId },
    select: { enforceUniqueMemberPhone: true, enforceUniqueMemberEmail: true },
  });

  const nextNames =
    input.fullName !== undefined || input.firstName !== undefined || input.lastName !== undefined
      ? splitFullName(
          input.fullName,
          input.firstName ?? existing.firstName ?? undefined,
          input.lastName !== undefined ? input.lastName : existing.lastName
        )
      : null;

  const updated = await prisma.$transaction(
    async (tx) => {
      await assertNoDuplicateActiveMember(tx, {
        organizationId: caller.organizationId,
        phone: input.phone,
        email: input.email,
        excludeMemberId: existing.id,
        enforcePhone: Boolean(org?.enforceUniqueMemberPhone && input.phone !== undefined),
        enforceEmail: Boolean(org?.enforceUniqueMemberEmail && input.email !== undefined && input.email !== null),
      });

      const addressValue = input.address !== undefined ? input.address : input.addressLine;

      const member = await tx.member.update({
        where: { id: existing.id },
        data: {
          ...(input.branchId !== undefined ? { branchId: input.branchId } : {}),
          ...(input.assignedTrainerId !== undefined
            ? { assignedTrainerId: input.assignedTrainerId }
            : {}),
          ...(nextNames
            ? {
                firstName: nextNames.firstName,
                lastName: nextNames.lastName,
                fullName: nextNames.fullName,
              }
            : {}),
          ...(input.avatarUrl !== undefined ? { avatarUrl: input.avatarUrl } : {}),
          ...(input.dateOfBirth !== undefined
            ? { dateOfBirth: input.dateOfBirth ? new Date(input.dateOfBirth) : null }
            : {}),
          ...(input.gender !== undefined ? { gender: input.gender } : {}),
          ...(input.email !== undefined ? { email: input.email } : {}),
          ...(input.phone !== undefined ? { phone: input.phone } : {}),
          ...(addressValue !== undefined ? { address: addressValue } : {}),
          ...(input.city !== undefined ? { city: input.city } : {}),
          ...(input.state !== undefined ? { state: input.state } : {}),
          ...(input.country !== undefined ? { country: input.country } : {}),
          ...(input.postalCode !== undefined ? { postalCode: input.postalCode } : {}),
          ...(input.emergencyContact !== undefined
            ? { emergencyContact: input.emergencyContact }
            : {}),
          ...(input.emergencyContactName !== undefined
            ? { emergencyContactName: input.emergencyContactName }
            : {}),
          ...(input.emergencyContactRelation !== undefined
            ? { emergencyContactRelation: input.emergencyContactRelation }
            : {}),
          ...(input.emergencyContactPhone !== undefined
            ? { emergencyContactPhone: input.emergencyContactPhone }
            : {}),
          ...(input.fitnessGoal !== undefined ? { fitnessGoal: input.fitnessGoal } : {}),
          ...(input.medicalNotes !== undefined && canSensitive
            ? { medicalNotes: input.medicalNotes }
            : {}),
          ...(input.notes !== undefined ? { notes: input.notes } : {}),
          ...(input.tags !== undefined ? { tags: input.tags } : {}),
          ...(input.source !== undefined ? { source: input.source } : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
          ...(input.joinDate !== undefined && input.joinDate
            ? { joinDate: new Date(input.joinDate) }
            : {}),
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
          branchId: member.branchId,
          memberId: member.id,
          actorUserId: caller.userId,
          type: "MEMBER_UPDATED",
          title: "Member profile updated",
          description: `Updated fields: ${Object.keys(input).join(", ")}`,
          metadata: { updatedFields: Object.keys(input) },
        },
      });

      return member;
    },
    { timeout: 20000, maxWait: 10000 }
  );

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "MEMBER_UPDATED",
    targetType: "Member",
    targetId: updated.id,
    metadata: { updatedFields: Object.keys(input) },
    ipAddress,
  });

  return serializeMember(updated, canSensitive);
}

export async function deleteMember(
  caller: AuthenticatedContext,
  memberId: string,
  ipAddress?: string
) {
  const existing = await getAuthorizedMemberOrThrow(caller, memberId);

  const [financialCount, attendanceCount, membershipCount] = await Promise.all([
    prisma.payment.count({ where: { organizationId: caller.organizationId, memberId: existing.id } }),
    prisma.attendance.count({ where: { organizationId: caller.organizationId, memberId: existing.id } }),
    prisma.membership.count({ where: { organizationId: caller.organizationId, memberId: existing.id } }),
  ]);

  const hasHistory = financialCount > 0 || attendanceCount > 0 || membershipCount > 0;
  const now = new Date();

  await prisma.$transaction(
    async (tx) => {
      await tx.member.update({
        where: { id: existing.id },
        data: { status: MemberStatus.ARCHIVED, deletedAt: now },
      });

      await tx.memberActivity.create({
        data: {
          organizationId: caller.organizationId,
          branchId: existing.branchId,
          memberId: existing.id,
          actorUserId: caller.userId,
          type: "MEMBER_ARCHIVED",
          title: "Member archived",
          description: hasHistory
            ? "Soft-deleted and archived member while preserving financial, membership, and attendance history."
            : "Member archived / soft-deleted.",
        },
      });
    },
    { timeout: 20000, maxWait: 10000 }
  );

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "MEMBER_ARCHIVED",
    targetType: "Member",
    targetId: existing.id,
    metadata: { preservedHistory: hasHistory },
    ipAddress,
  });

  return { id: existing.id, archived: true, preservedHistory: hasHistory };
}

export async function getMemberStats(caller: AuthenticatedContext, branchId?: string) {
  if (branchId && !caller.allBranchesAccess && !caller.branchIds.includes(branchId)) {
    throw new AppError("Forbidden: you do not have access to this branch", 403);
  }

  const trainerScopeId = await resolveTrainerScopeId(caller);
  const org = await prisma.organization.findFirst({
    where: { id: caller.organizationId },
    select: { timezone: true },
  });
  const tz = org?.timezone ?? "Asia/Kolkata";
  const { year, month } = getZonedDateParts(new Date(), tz);
  const monthStart = zonedStartOfDayUtc(year, month, 1, tz);

  const scopeWhere: Prisma.MemberWhereInput = {
    organizationId: caller.organizationId,
    deletedAt: null,
    status: { not: "ARCHIVED" },
    ...(branchId
      ? { branchId }
      : caller.allBranchesAccess
        ? {}
        : { branchId: { in: caller.branchIds } }),
    ...(trainerScopeId ? { assignedTrainerId: trainerScopeId } : {}),
  };

  const [
    totalMembers,
    activeMembers,
    inactiveMembers,
    newMembersThisMonth,
    withoutActiveMemberships,
    branchGroups,
    membershipStatusGroups,
    branches,
  ] = await Promise.all([
    prisma.member.count({ where: scopeWhere }),
    prisma.member.count({ where: { ...scopeWhere, status: "ACTIVE" } }),
    prisma.member.count({
      where: { ...scopeWhere, status: { in: ["INACTIVE", "EXPIRED", "SUSPENDED"] } },
    }),
    prisma.member.count({ where: { ...scopeWhere, joinDate: { gte: monthStart } } }),
    prisma.member.count({
      where: {
        ...scopeWhere,
        memberships: { none: { status: "ACTIVE" } },
      },
    }),
    prisma.member.groupBy({
      by: ["branchId"],
      where: scopeWhere,
      _count: { _all: true },
    }),
    prisma.member.groupBy({
      by: ["status"],
      where: scopeWhere,
      _count: { _all: true },
    }),
    prisma.branch.findMany({
      where: {
        organizationId: caller.organizationId,
        deletedAt: null,
        ...(caller.allBranchesAccess ? {} : { id: { in: caller.branchIds } }),
      },
      select: { id: true, name: true, code: true },
    }),
  ]);

  const branchMap = new Map(branches.map((b) => [b.id, b]));

  return {
    totalMembers,
    activeMembers,
    inactiveMembers,
    newMembersThisMonth,
    membersWithoutActiveMemberships: withoutActiveMemberships,
    membersByBranch: branchGroups.map((g) => ({
      branchId: g.branchId,
      branchName: branchMap.get(g.branchId)?.name ?? "Unknown",
      branchCode: branchMap.get(g.branchId)?.code ?? "",
      count: g._count._all,
    })),
    membersByMembershipStatus: membershipStatusGroups.map((g) => ({
      status: g.status,
      count: g._count._all,
    })),
  };
}

export async function createMemberNote(
  caller: AuthenticatedContext,
  memberId: string,
  input: CreateMemberNoteInput,
  ipAddress?: string
) {
  const member = await getAuthorizedMemberOrThrow(caller, memberId);
  if (input.category === MemberNoteCategory.MEDICAL && !canViewSensitiveMemberData(caller)) {
    throw new AppError("Forbidden: members.view_sensitive permission required for medical notes", 403);
  }

  const note = await prisma.$transaction(
    async (tx) => {
      const created = await tx.memberNote.create({
        data: {
          organizationId: caller.organizationId,
          branchId: member.branchId,
          memberId: member.id,
          category: input.category,
          title: input.title ?? null,
          content: input.content,
          createdByUserId: caller.userId,
          updatedByUserId: caller.userId,
        },
        include: { createdBy: { select: { id: true, fullName: true } } },
      });

      await tx.memberActivity.create({
        data: {
          organizationId: caller.organizationId,
          branchId: member.branchId,
          memberId: member.id,
          actorUserId: caller.userId,
          type: "NOTE_ADDED",
          title: `${input.category} note added`,
          description: input.title ?? input.content.slice(0, 120),
          metadata: { noteId: created.id, category: input.category },
        },
      });

      return created;
    },
    { timeout: 20000, maxWait: 10000 }
  );

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "MEMBER_NOTE_CREATED",
    targetType: "MemberNote",
    targetId: note.id,
    ipAddress,
  });

  return note;
}

export async function listMemberNotes(
  caller: AuthenticatedContext,
  memberId: string,
  page = 1,
  limit = 20
) {
  const member = await getAuthorizedMemberOrThrow(caller, memberId);
  const canSensitive = canViewSensitiveMemberData(caller);
  const skip = (page - 1) * limit;

  const where: Prisma.MemberNoteWhereInput = {
    organizationId: caller.organizationId,
    memberId: member.id,
    deletedAt: null,
    ...(canSensitive ? {} : { category: { not: "MEDICAL" } }),
  };

  const [total, items] = await Promise.all([
    prisma.memberNote.count({ where }),
    prisma.memberNote.findMany({
      where,
      include: { createdBy: { select: { id: true, fullName: true } } },
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    }),
  ]);

  return {
    items,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function updateMemberNote(
  caller: AuthenticatedContext,
  memberId: string,
  noteId: string,
  input: UpdateMemberNoteInput,
  ipAddress?: string
) {
  const member = await getAuthorizedMemberOrThrow(caller, memberId);
  const existing = await prisma.memberNote.findFirst({
    where: {
      id: noteId,
      organizationId: caller.organizationId,
      memberId: member.id,
      deletedAt: null,
    },
  });
  if (!existing) {
    throw new AppError("Member note not found", 404);
  }

  const nextCategory = input.category ?? existing.category;
  if (
    (existing.category === MemberNoteCategory.MEDICAL ||
      nextCategory === MemberNoteCategory.MEDICAL) &&
    !canViewSensitiveMemberData(caller)
  ) {
    throw new AppError("Forbidden: members.view_sensitive permission required", 403);
  }

  const updated = await prisma.$transaction(
    async (tx) => {
      const note = await tx.memberNote.update({
        where: { id: existing.id },
        data: {
          ...(input.category !== undefined ? { category: input.category } : {}),
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.content !== undefined ? { content: input.content } : {}),
          updatedByUserId: caller.userId,
        },
        include: { createdBy: { select: { id: true, fullName: true } } },
      });

      await tx.memberActivity.create({
        data: {
          organizationId: caller.organizationId,
          branchId: member.branchId,
          memberId: member.id,
          actorUserId: caller.userId,
          type: "NOTE_UPDATED",
          title: "Member note updated",
          description: note.title ?? note.content.slice(0, 120),
          metadata: { noteId: note.id },
        },
      });

      return note;
    },
    { timeout: 20000, maxWait: 10000 }
  );

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "MEMBER_NOTE_UPDATED",
    targetType: "MemberNote",
    targetId: updated.id,
    ipAddress,
  });

  return updated;
}

export async function deleteMemberNote(
  caller: AuthenticatedContext,
  memberId: string,
  noteId: string,
  ipAddress?: string
) {
  const member = await getAuthorizedMemberOrThrow(caller, memberId);
  const existing = await prisma.memberNote.findFirst({
    where: {
      id: noteId,
      organizationId: caller.organizationId,
      memberId: member.id,
      deletedAt: null,
    },
  });
  if (!existing) {
    throw new AppError("Member note not found", 404);
  }

  if (existing.category === MemberNoteCategory.MEDICAL && !canViewSensitiveMemberData(caller)) {
    throw new AppError("Forbidden: members.view_sensitive permission required", 403);
  }

  await prisma.$transaction(
    async (tx) => {
      await tx.memberNote.update({
        where: { id: existing.id },
        data: { deletedAt: new Date(), updatedByUserId: caller.userId },
      });

      await tx.memberActivity.create({
        data: {
          organizationId: caller.organizationId,
          branchId: member.branchId,
          memberId: member.id,
          actorUserId: caller.userId,
          type: "NOTE_DELETED",
          title: "Member note removed",
          description: existing.title ?? `Deleted ${existing.category} note`,
          metadata: { noteId: existing.id },
        },
      });
    },
    { timeout: 20000, maxWait: 10000 }
  );

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "MEMBER_NOTE_DELETED",
    targetType: "MemberNote",
    targetId: existing.id,
    ipAddress,
  });
}
