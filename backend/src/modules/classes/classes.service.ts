import { ClassAttendanceStatus, ClassBookingStatus, ClassStatus, Prisma } from "@prisma/client";
import { prisma } from "../../config/database";
import { AuthenticatedContext } from "../../middleware/tenantContext";
import { recordAuditLog } from "../../services/audit.service";
import { AppError } from "../../utils/apiResponse";
import { generateNextDocumentNumber } from "../billing/sequence.service";
import {
  BookClassSessionInput,
  CreateClassInput,
  CreateClassSessionInput,
  ListBookingsQuery,
  ListClassesQuery,
  SessionCalendarQuery,
  UpdateClassInput,
  UpdateClassSessionInput,
} from "./classes.validation";

function serializeClass(c: {
  id: string;
  organizationId: string;
  branchId: string;
  trainerId: string;
  title: string;
  description: string | null;
  category: string;
  classType: string | null;
  difficulty: string;
  durationMin: number;
  studioRoom: string;
  capacity: number;
  waitlistCapacity: number;
  isPaid: boolean;
  priceInr: Prisma.Decimal;
  requiredMembershipPlanIds: string[];
  allowAllActiveMemberships: boolean;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  branch?: { id: string; code: string; name: string };
  trainer?: { id: string; fullName: string; specialty: string };
}) {
  return {
    ...c,
    priceInr: Number(c.priceInr),
  };
}

// -----------------------------------------------------------------------------
// GROUP CLASS MANAGEMENT
// -----------------------------------------------------------------------------

async function getAuthorizedClassOrThrow(caller: AuthenticatedContext, classId: string) {
  const gymClass = await prisma.class.findFirst({
    where: { id: classId, organizationId: caller.organizationId, deletedAt: null },
    include: {
      branch: { select: { id: true, code: true, name: true } },
      trainer: { select: { id: true, fullName: true, specialty: true } },
    },
  });
  if (!gymClass) throw new AppError("Class not found", 404);
  if (!caller.allBranchesAccess && !caller.branchIds.includes(gymClass.branchId)) {
    throw new AppError("Forbidden: class belongs to an unassigned branch", 403);
  }
  return gymClass;
}

export async function createGroupClass(
  caller: AuthenticatedContext,
  input: CreateClassInput,
  ipAddress?: string
) {
  if (!caller.allBranchesAccess && !caller.branchIds.includes(input.branchId)) {
    throw new AppError("Forbidden: you do not have access to this branch", 403);
  }

  const [branch, trainer] = await Promise.all([
    prisma.branch.findFirst({
      where: { id: input.branchId, organizationId: caller.organizationId, deletedAt: null },
      select: { id: true },
    }),
    prisma.trainer.findFirst({
      where: { id: input.trainerId, organizationId: caller.organizationId, deletedAt: null },
      select: { id: true },
    }),
  ]);
  if (!branch) throw new AppError("Branch not found in your organization", 404);
  if (!trainer) throw new AppError("Trainer not found in your organization", 404);

  const created = await prisma.class.create({
    data: {
      organizationId: caller.organizationId,
      branchId: input.branchId,
      trainerId: input.trainerId,
      title: input.title,
      description: input.description ?? null,
      category: input.category,
      classType: input.classType ?? input.category,
      difficulty: input.difficulty,
      durationMin: input.durationMin,
      studioRoom: input.studioRoom,
      capacity: input.capacity,
      waitlistCapacity: input.waitlistCapacity,
      isPaid: input.isPaid,
      priceInr: input.priceInr,
      requiredMembershipPlanIds: input.requiredMembershipPlanIds,
      allowAllActiveMemberships: input.allowAllActiveMemberships,
      isActive: input.isActive,
    },
    include: {
      branch: { select: { id: true, code: true, name: true } },
      trainer: { select: { id: true, fullName: true, specialty: true } },
    },
  });

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "CLASS_CREATED",
    targetType: "Class",
    targetId: created.id,
    metadata: { title: created.title, category: created.category, branchId: created.branchId },
    ipAddress,
  });

  return serializeClass(created);
}

export async function listGroupClasses(caller: AuthenticatedContext, query: ListClassesQuery) {
  if (query.branchId && !caller.allBranchesAccess && !caller.branchIds.includes(query.branchId)) {
    throw new AppError("Forbidden: you do not have access to this branch", 403);
  }

  const where: Prisma.ClassWhereInput = {
    organizationId: caller.organizationId,
    deletedAt: null,
    ...(query.branchId
      ? { branchId: query.branchId }
      : caller.allBranchesAccess
        ? {}
        : { branchId: { in: caller.branchIds } }),
    ...(query.trainerId ? { trainerId: query.trainerId } : {}),
    ...(query.category ? { category: { equals: query.category, mode: "insensitive" } } : {}),
    ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
    ...(query.q
      ? {
          OR: [
            { title: { contains: query.q, mode: "insensitive" } },
            { category: { contains: query.q, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const skip = (query.page - 1) * query.limit;
  const [total, items] = await Promise.all([
    prisma.class.count({ where }),
    prisma.class.findMany({
      where,
      include: {
        branch: { select: { id: true, code: true, name: true } },
        trainer: { select: { id: true, fullName: true, specialty: true } },
      },
      orderBy: { title: "asc" },
      skip,
      take: query.limit,
    }),
  ]);

  return {
    items: items.map(serializeClass),
    pagination: { page: query.page, limit: query.limit, total, totalPages: Math.max(1, Math.ceil(total / query.limit)) },
  };
}

export async function getGroupClassById(caller: AuthenticatedContext, classId: string) {
  const c = await getAuthorizedClassOrThrow(caller, classId);
  return serializeClass(c);
}

export async function updateGroupClass(
  caller: AuthenticatedContext,
  classId: string,
  input: UpdateClassInput
) {
  const existing = await getAuthorizedClassOrThrow(caller, classId);
  if (input.branchId && !caller.allBranchesAccess && !caller.branchIds.includes(input.branchId)) {
    throw new AppError("Forbidden: you do not have access to target branch", 403);
  }
  if (input.trainerId) {
    const t = await prisma.trainer.findFirst({
      where: { id: input.trainerId, organizationId: caller.organizationId, deletedAt: null },
      select: { id: true },
    });
    if (!t) throw new AppError("Trainer not found in your organization", 404);
  }

  const updated = await prisma.class.update({
    where: { id: existing.id },
    data: {
      ...(input.branchId !== undefined ? { branchId: input.branchId } : {}),
      ...(input.trainerId !== undefined ? { trainerId: input.trainerId } : {}),
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.category !== undefined ? { category: input.category } : {}),
      ...(input.classType !== undefined ? { classType: input.classType } : {}),
      ...(input.difficulty !== undefined ? { difficulty: input.difficulty } : {}),
      ...(input.durationMin !== undefined ? { durationMin: input.durationMin } : {}),
      ...(input.studioRoom !== undefined ? { studioRoom: input.studioRoom } : {}),
      ...(input.capacity !== undefined ? { capacity: input.capacity } : {}),
      ...(input.waitlistCapacity !== undefined ? { waitlistCapacity: input.waitlistCapacity } : {}),
      ...(input.isPaid !== undefined ? { isPaid: input.isPaid } : {}),
      ...(input.priceInr !== undefined ? { priceInr: input.priceInr } : {}),
      ...(input.requiredMembershipPlanIds !== undefined
        ? { requiredMembershipPlanIds: input.requiredMembershipPlanIds }
        : {}),
      ...(input.allowAllActiveMemberships !== undefined
        ? { allowAllActiveMemberships: input.allowAllActiveMemberships }
        : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    },
    include: {
      branch: { select: { id: true, code: true, name: true } },
      trainer: { select: { id: true, fullName: true, specialty: true } },
    },
  });

  return serializeClass(updated);
}

export async function setClassActivation(
  caller: AuthenticatedContext,
  classId: string,
  isActive: boolean,
  ipAddress?: string
) {
  const existing = await getAuthorizedClassOrThrow(caller, classId);
  const updated = await prisma.class.update({
    where: { id: existing.id },
    data: { isActive },
    include: {
      branch: { select: { id: true, code: true, name: true } },
      trainer: { select: { id: true, fullName: true, specialty: true } },
    },
  });
  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: isActive ? "CLASS_ACTIVATED" : "CLASS_DEACTIVATED",
    targetType: "Class",
    targetId: updated.id,
    ipAddress,
  });
  return serializeClass(updated);
}

// -----------------------------------------------------------------------------
// CLASS SCHEDULING & SESSIONS (WITH TRAINER CONFLICT & DUPLICATE PROTECTION)
// -----------------------------------------------------------------------------

async function assertNoSessionConflictsTx(
  tx: Prisma.TransactionClient,
  params: {
    organizationId: string;
    classId: string;
    trainerId: string;
    startsAt: Date;
    endsAt: Date;
    excludeSessionId?: string;
  }
) {
  const duplicateSession = await tx.classSession.findFirst({
    where: {
      organizationId: params.organizationId,
      classId: params.classId,
      startsAt: params.startsAt,
      status: { not: ClassStatus.CANCELLED },
      ...(params.excludeSessionId ? { id: { not: params.excludeSessionId } } : {}),
    },
    select: { id: true },
  });
  if (duplicateSession) {
    throw new AppError("A session for this class is already scheduled at that start time", 409);
  }

  const trainerConflict = await tx.classSession.findFirst({
    where: {
      organizationId: params.organizationId,
      trainerId: params.trainerId,
      status: { not: ClassStatus.CANCELLED },
      startsAt: { lt: params.endsAt },
      endsAt: { gt: params.startsAt },
      ...(params.excludeSessionId ? { id: { not: params.excludeSessionId } } : {}),
    },
    select: { id: true, startsAt: true, endsAt: true },
  });
  if (trainerConflict) {
    throw new AppError(
      `Trainer already has an overlapping class session (${trainerConflict.startsAt.toISOString()} - ${trainerConflict.endsAt.toISOString()})`,
      409
    );
  }

  const trialConflict = await tx.leadTrial.findFirst({
    where: {
      organizationId: params.organizationId,
      trainerId: params.trainerId,
      status: { in: ["SCHEDULED", "CONFIRMED"] },
      startTime: { lt: params.endsAt },
      endTime: { gt: params.startsAt },
    },
    select: { id: true },
  });
  if (trialConflict) {
    throw new AppError("Trainer has an overlapping CRM trial session during this time window", 409);
  }
}

export async function createClassSession(
  caller: AuthenticatedContext,
  classId: string,
  input: CreateClassSessionInput,
  ipAddress?: string
) {
  const gymClass = await getAuthorizedClassOrThrow(caller, classId);
  if (!gymClass.isActive) {
    throw new AppError("Cannot schedule sessions for an inactive class", 400);
  }

  const branchId = input.branchId ?? gymClass.branchId;
  if (!caller.allBranchesAccess && !caller.branchIds.includes(branchId)) {
    throw new AppError("Forbidden: you do not have access to this branch", 403);
  }
  const trainerId = input.trainerId ?? gymClass.trainerId;
  const trainer = await prisma.trainer.findFirst({
    where: { id: trainerId, organizationId: caller.organizationId, deletedAt: null },
    select: { id: true },
  });
  if (!trainer) throw new AppError("Trainer not found in your organization", 404);

  const startsAt = new Date(input.startsAt);
  const endsAt = new Date(input.endsAt);

  const session = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"trainer-sess:" + trainerId}))`;

    await assertNoSessionConflictsTx(tx, {
      organizationId: caller.organizationId,
      classId: gymClass.id,
      trainerId,
      startsAt,
      endsAt,
    });

    return tx.classSession.create({
      data: {
        organizationId: caller.organizationId,
        branchId,
        classId: gymClass.id,
        trainerId,
        sessionDate: new Date(startsAt.toISOString().slice(0, 10)),
        startsAt,
        endsAt,
        capacity: input.capacity ?? gymClass.capacity,
        waitlistCapacity: input.waitlistCapacity ?? gymClass.waitlistCapacity,
        bookingDeadline: input.bookingDeadline ? new Date(input.bookingDeadline) : null,
        status: ClassStatus.SCHEDULED,
      },
      include: {
        gymClass: { select: { id: true, title: true, category: true, capacity: true, waitlistCapacity: true } },
        trainer: { select: { id: true, fullName: true } },
        branch: { select: { id: true, code: true, name: true } },
      },
    });
  });

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "CLASS_SESSION_CREATED",
    targetType: "ClassSession",
    targetId: session.id,
    metadata: { classId: gymClass.id, trainerId, startsAt: startsAt.toISOString() },
    ipAddress,
  });

  return session;
}

export async function listClassSessionsForClass(caller: AuthenticatedContext, classId: string) {
  await getAuthorizedClassOrThrow(caller, classId);
  return prisma.classSession.findMany({
    where: { organizationId: caller.organizationId, classId },
    include: {
      trainer: { select: { id: true, fullName: true } },
      branch: { select: { id: true, name: true } },
      _count: { select: { bookings: true } },
    },
    orderBy: { startsAt: "asc" },
  });
}

async function getAuthorizedSessionOrThrow(caller: AuthenticatedContext, sessionId: string) {
  const session = await prisma.classSession.findFirst({
    where: { id: sessionId, organizationId: caller.organizationId },
    include: {
      gymClass: true,
      trainer: { select: { id: true, fullName: true, specialty: true } },
      branch: { select: { id: true, code: true, name: true } },
    },
  });
  if (!session) throw new AppError("Class session not found", 404);
  if (!caller.allBranchesAccess && !caller.branchIds.includes(session.branchId)) {
    throw new AppError("Forbidden: session belongs to an unassigned branch", 403);
  }
  return session;
}

export async function getClassSessionById(caller: AuthenticatedContext, sessionId: string) {
  const session = await getAuthorizedSessionOrThrow(caller, sessionId);
  const [confirmedCount, waitlistedCount] = await Promise.all([
    prisma.classBooking.count({ where: { classSessionId: session.id, status: "CONFIRMED" } }),
    prisma.classBooking.count({ where: { classSessionId: session.id, status: "WAITLISTED" } }),
  ]);
  const maxCap = session.capacity ?? session.gymClass.capacity;
  return {
    ...session,
    effectiveCapacity: maxCap,
    confirmedBookingsCount: confirmedCount,
    waitlistedCount,
    availableSlots: Math.max(0, maxCap - confirmedCount),
  };
}

export async function updateClassSession(
  caller: AuthenticatedContext,
  sessionId: string,
  input: UpdateClassSessionInput
) {
  const existing = await getAuthorizedSessionOrThrow(caller, sessionId);
  if (existing.status === "CANCELLED") {
    throw new AppError("Cancelled sessions cannot be updated", 409);
  }

  const nextTrainerId = input.trainerId ?? existing.trainerId;
  const nextStartsAt = input.startsAt ? new Date(input.startsAt) : existing.startsAt;
  const nextEndsAt = input.endsAt ? new Date(input.endsAt) : existing.endsAt;
  if (nextEndsAt <= nextStartsAt) {
    throw new AppError("endsAt must be later than startsAt", 422);
  }

  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"trainer-sess:" + nextTrainerId}))`;

    if (input.capacity !== undefined) {
      const confirmed = await tx.classBooking.count({
        where: { classSessionId: existing.id, status: "CONFIRMED" },
      });
      if (input.capacity < confirmed) {
        throw new AppError(
          `Cannot reduce session capacity (${input.capacity}) below confirmed bookings (${confirmed})`,
          409
        );
      }
    }

    await assertNoSessionConflictsTx(tx, {
      organizationId: caller.organizationId,
      classId: existing.classId,
      trainerId: nextTrainerId,
      startsAt: nextStartsAt,
      endsAt: nextEndsAt,
      excludeSessionId: existing.id,
    });

    return tx.classSession.update({
      where: { id: existing.id },
      data: {
        ...(input.trainerId !== undefined ? { trainerId: input.trainerId } : {}),
        ...(input.startsAt !== undefined ? { startsAt: nextStartsAt } : {}),
        ...(input.endsAt !== undefined ? { endsAt: nextEndsAt } : {}),
        ...(input.capacity !== undefined ? { capacity: input.capacity } : {}),
        ...(input.waitlistCapacity !== undefined ? { waitlistCapacity: input.waitlistCapacity } : {}),
        ...(input.bookingDeadline !== undefined
          ? { bookingDeadline: input.bookingDeadline ? new Date(input.bookingDeadline) : null }
          : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
      },
      include: {
        gymClass: { select: { id: true, title: true, category: true } },
        trainer: { select: { id: true, fullName: true } },
        branch: { select: { id: true, name: true } },
      },
    });
  });
}

export async function cancelClassSession(
  caller: AuthenticatedContext,
  sessionId: string,
  reason: string,
  ipAddress?: string
) {
  const existing = await getAuthorizedSessionOrThrow(caller, sessionId);
  if (existing.status === "CANCELLED") {
    throw new AppError("Session is already cancelled", 409);
  }

  const now = new Date();
  const updated = await prisma.$transaction(async (tx) => {
    const sess = await tx.classSession.update({
      where: { id: existing.id },
      data: {
        status: ClassStatus.CANCELLED,
        cancellationReason: reason,
        cancelledAt: now,
      },
    });
    await tx.classBooking.updateMany({
      where: {
        classSessionId: existing.id,
        status: { in: ["CONFIRMED", "WAITLISTED", "PENDING"] },
      },
      data: {
        status: ClassBookingStatus.CANCELLED,
        cancelledAt: now,
        cancelReason: `Session cancelled: ${reason}`,
      },
    });
    return sess;
  });

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "CLASS_SESSION_CANCELLED",
    targetType: "ClassSession",
    targetId: updated.id,
    metadata: { reason },
    ipAddress,
  });

  return updated;
}

export async function getClassSessionsCalendar(
  caller: AuthenticatedContext,
  query: SessionCalendarQuery
) {
  if (query.branchId && !caller.allBranchesAccess && !caller.branchIds.includes(query.branchId)) {
    throw new AppError("Forbidden: you do not have access to this branch", 403);
  }
  const from = query.fromDate ? new Date(query.fromDate) : new Date(Date.now() - 24 * 60 * 60 * 1000);
  const to = query.toDate ? new Date(query.toDate) : new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);

  return prisma.classSession.findMany({
    where: {
      organizationId: caller.organizationId,
      startsAt: { gte: from, lte: to },
      ...(query.branchId
        ? { branchId: query.branchId }
        : caller.allBranchesAccess
          ? {}
          : { branchId: { in: caller.branchIds } }),
      ...(query.trainerId ? { trainerId: query.trainerId } : {}),
      ...(query.status ? { status: query.status } : {}),
    },
    include: {
      gymClass: { select: { id: true, title: true, category: true, capacity: true, studioRoom: true } },
      trainer: { select: { id: true, fullName: true } },
      branch: { select: { id: true, code: true, name: true } },
      _count: { select: { bookings: true } },
    },
    orderBy: { startsAt: "asc" },
  });
}

// -----------------------------------------------------------------------------
// CLASS BOOKINGS, WAITLIST PROMOTION & SEPARATE CLASS ATTENDANCE
// -----------------------------------------------------------------------------

export async function bookClassSession(
  caller: AuthenticatedContext,
  sessionId: string,
  input: BookClassSessionInput,
  ipAddress?: string
) {
  const session = await getAuthorizedSessionOrThrow(caller, sessionId);
  if (session.status !== "SCHEDULED") {
    throw new AppError(`Cannot book a session in status ${session.status}`, 409);
  }
  if (session.bookingDeadline && session.bookingDeadline < new Date()) {
    throw new AppError("Booking deadline for this session has passed", 400);
  }

  const booking = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"class-book:" + session.id}))`;

    const member = await tx.member.findFirst({
      where: { id: input.memberId, organizationId: caller.organizationId, deletedAt: null },
      select: { id: true, branchId: true, fullName: true, memberCode: true, status: true },
    });
    if (!member) throw new AppError("Member not found in your organization", 404);
    if (member.status === "ARCHIVED" || member.status === "SUSPENDED") {
      throw new AppError(`Member status (${member.status}) is not eligible to book classes`, 400);
    }

    // Validate active membership & group class eligibility
    const now = new Date();
    const activeMembership = await tx.membership.findFirst({
      where: {
        organizationId: caller.organizationId,
        memberId: member.id,
        status: "ACTIVE",
        endDate: { gte: now },
      },
      include: { membershipPlan: true },
      orderBy: { endDate: "desc" },
    });
    if (!activeMembership) {
      throw new AppError("Member does not have an active membership to book this class", 403);
    }
    if (!activeMembership.membershipPlan.groupClassAccess) {
      throw new AppError("Member's current plan does not include group class access", 403);
    }
    if (
      !session.gymClass.allowAllActiveMemberships &&
      session.gymClass.requiredMembershipPlanIds.length > 0 &&
      !session.gymClass.requiredMembershipPlanIds.includes(activeMembership.membershipPlanId)
    ) {
      throw new AppError("Member's current plan is not eligible for this class", 403);
    }

    const existingBooking = await tx.classBooking.findUnique({
      where: {
        classSessionId_memberId: {
          classSessionId: session.id,
          memberId: member.id,
        },
      },
    });
    if (existingBooking && existingBooking.status !== "CANCELLED") {
      throw new AppError("Member is already booked or waitlisted for this session", 409);
    }

    const effectiveCap = session.capacity ?? session.gymClass.capacity;
    const effectiveWaitlistCap = session.waitlistCapacity ?? session.gymClass.waitlistCapacity;

    const [confirmedCount, waitlistedCount] = await Promise.all([
      tx.classBooking.count({
        where: { classSessionId: session.id, status: { in: ["CONFIRMED", "ATTENDED"] } },
      }),
      tx.classBooking.count({
        where: { classSessionId: session.id, status: "WAITLISTED" },
      }),
    ]);

    let targetStatus: ClassBookingStatus;
    let waitlistPosition: number | null = null;
    if (confirmedCount < effectiveCap) {
      targetStatus = ClassBookingStatus.CONFIRMED;
    } else if (waitlistedCount < effectiveWaitlistCap) {
      targetStatus = ClassBookingStatus.WAITLISTED;
      waitlistPosition = waitlistedCount + 1;
    } else {
      throw new AppError("Class session and waitlist are completely full", 409);
    }

    const bookingCode =
      existingBooking?.bookingCode ??
      (await generateNextDocumentNumber(tx, {
        organizationId: caller.organizationId,
        prefix: "BK",
      }));

    if (existingBooking && existingBooking.status === "CANCELLED") {
      return tx.classBooking.update({
        where: { id: existingBooking.id },
        data: {
          status: targetStatus,
          waitlistPosition,
          cancelledAt: null,
          cancelReason: null,
          bookedByUserId: caller.userId,
        },
        include: {
          member: { select: { id: true, memberCode: true, fullName: true } },
          classSession: { include: { gymClass: { select: { id: true, title: true } } } },
        },
      });
    }

    return tx.classBooking.create({
      data: {
        organizationId: caller.organizationId,
        classSessionId: session.id,
        memberId: member.id,
        bookingCode,
        status: targetStatus,
        waitlistPosition,
        amountInr: session.gymClass.isPaid ? session.gymClass.priceInr : 0,
        bookedByUserId: caller.userId,
      },
      include: {
        member: { select: { id: true, memberCode: true, fullName: true } },
        classSession: { include: { gymClass: { select: { id: true, title: true } } } },
      },
    });
  });

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "CLASS_BOOKING_CREATED",
    targetType: "ClassBooking",
    targetId: booking.id,
    metadata: { status: booking.status, waitlistPosition: booking.waitlistPosition },
    ipAddress,
  });

  return booking;
}

export async function listClassBookings(caller: AuthenticatedContext, query: ListBookingsQuery) {
  if (query.branchId && !caller.allBranchesAccess && !caller.branchIds.includes(query.branchId)) {
    throw new AppError("Forbidden: you do not have access to this branch", 403);
  }

  const where: Prisma.ClassBookingWhereInput = {
    organizationId: caller.organizationId,
    ...(query.classSessionId ? { classSessionId: query.classSessionId } : {}),
    ...(query.memberId ? { memberId: query.memberId } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.branchId
      ? { classSession: { branchId: query.branchId } }
      : caller.allBranchesAccess
        ? {}
        : { classSession: { branchId: { in: caller.branchIds } } }),
  };

  const skip = (query.page - 1) * query.limit;
  const [total, items] = await Promise.all([
    prisma.classBooking.count({ where }),
    prisma.classBooking.findMany({
      where,
      include: {
        member: { select: { id: true, memberCode: true, fullName: true, phone: true } },
        classSession: {
          include: {
            gymClass: { select: { id: true, title: true, category: true } },
            trainer: { select: { id: true, fullName: true } },
            branch: { select: { id: true, name: true } },
          },
        },
        attendance: true,
      },
      orderBy: { createdAt: "desc" },
      skip,
      take: query.limit,
    }),
  ]);

  return {
    items,
    pagination: { page: query.page, limit: query.limit, total, totalPages: Math.max(1, Math.ceil(total / query.limit)) },
  };
}

export async function cancelClassBookingAndPromoteWaitlist(
  caller: AuthenticatedContext,
  bookingId: string,
  reason: string,
  ipAddress?: string
) {
  const existing = await prisma.classBooking.findFirst({
    where: { id: bookingId, organizationId: caller.organizationId },
    include: { classSession: { include: { gymClass: true } } },
  });
  if (!existing) throw new AppError("Class booking not found", 404);
  if (
    !caller.allBranchesAccess &&
    !caller.branchIds.includes(existing.classSession.branchId)
  ) {
    throw new AppError("Forbidden: booking belongs to an unassigned branch", 403);
  }
  if (existing.status === "CANCELLED") {
    throw new AppError("Booking is already cancelled", 409);
  }
  if (existing.status === "ATTENDED") {
    throw new AppError("Attended bookings cannot be cancelled", 409);
  }

  const now = new Date();
  const result = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"class-book:" + existing.classSessionId}))`;

    const wasConfirmed = existing.status === "CONFIRMED";
    const cancelled = await tx.classBooking.update({
      where: { id: existing.id },
      data: {
        status: ClassBookingStatus.CANCELLED,
        waitlistPosition: null,
        cancelledAt: now,
        cancelReason: reason,
      },
    });

    let promotedBooking = null;
    if (wasConfirmed) {
      const nextWaitlisted = await tx.classBooking.findFirst({
        where: {
          organizationId: caller.organizationId,
          classSessionId: existing.classSessionId,
          status: ClassBookingStatus.WAITLISTED,
        },
        orderBy: [{ waitlistPosition: "asc" }, { createdAt: "asc" }],
      });

      if (nextWaitlisted) {
        promotedBooking = await tx.classBooking.update({
          where: { id: nextWaitlisted.id },
          data: {
            status: ClassBookingStatus.CONFIRMED,
            waitlistPosition: null,
            promotedFromWaitlistAt: now,
          },
          include: {
            member: { select: { id: true, memberCode: true, fullName: true } },
          },
        });

        // Re-index remaining waitlisted positions
        const remainingWaitlist = await tx.classBooking.findMany({
          where: {
            organizationId: caller.organizationId,
            classSessionId: existing.classSessionId,
            status: ClassBookingStatus.WAITLISTED,
          },
          orderBy: [{ waitlistPosition: "asc" }, { createdAt: "asc" }],
        });
        for (let idx = 0; idx < remainingWaitlist.length; idx += 1) {
          await tx.classBooking.update({
            where: { id: remainingWaitlist[idx]!.id },
            data: { waitlistPosition: idx + 1 },
          });
        }

        await tx.notification.create({
          data: {
            organizationId: caller.organizationId,
            title: "Class Waitlist Promoted",
            description: `${promotedBooking.member.fullName} was promoted from waitlist into ${existing.classSession.gymClass.title}`,
            type: "SUCCESS",
            href: `/classes`,
          },
        });
      }
    }

    return { cancelled, promotedBooking };
  });

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "CLASS_BOOKING_CANCELLED",
    targetType: "ClassBooking",
    targetId: existing.id,
    metadata: {
      reason,
      promotedBookingId: result.promotedBooking?.id ?? null,
    },
    ipAddress,
  });

  return result;
}

export async function markClassBookingAttendance(
  caller: AuthenticatedContext,
  bookingId: string,
  attendanceStatus: ClassAttendanceStatus,
  notes?: string | null,
  ipAddress?: string
) {
  const existing = await prisma.classBooking.findFirst({
    where: { id: bookingId, organizationId: caller.organizationId },
    include: { classSession: true },
  });
  if (!existing) throw new AppError("Class booking not found", 404);
  if (
    !caller.allBranchesAccess &&
    !caller.branchIds.includes(existing.classSession.branchId)
  ) {
    throw new AppError("Forbidden: booking belongs to an unassigned branch", 403);
  }
  if (existing.status === "CANCELLED" || existing.status === "WAITLISTED") {
    throw new AppError(
      `Cannot record class attendance for a booking in status ${existing.status}`,
      400
    );
  }

  const now = new Date();
  const nextBookingStatus =
    attendanceStatus === ClassAttendanceStatus.ABSENT
      ? ClassBookingStatus.NO_SHOW
      : ClassBookingStatus.ATTENDED;

  const result = await prisma.$transaction(async (tx) => {
    const booking = await tx.classBooking.update({
      where: { id: existing.id },
      data: {
        status: nextBookingStatus,
        ...(attendanceStatus !== "ABSENT" ? { checkedInAt: now } : {}),
      },
    });

    const attendance = await tx.classAttendance.upsert({
      where: { classBookingId: existing.id },
      create: {
        organizationId: caller.organizationId,
        branchId: existing.classSession.branchId,
        classSessionId: existing.classSessionId,
        classBookingId: existing.id,
        memberId: existing.memberId,
        status: attendanceStatus,
        checkedInAt: now,
        markedByUserId: caller.userId,
        notes: notes ?? null,
      },
      update: {
        status: attendanceStatus,
        checkedInAt: now,
        markedByUserId: caller.userId,
        ...(notes !== undefined ? { notes } : {}),
      },
    });

    return { booking, attendance };
  });

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "CLASS_ATTENDANCE_RECORDED",
    targetType: "ClassAttendance",
    targetId: result.attendance.id,
    metadata: { bookingId: existing.id, status: attendanceStatus },
    ipAddress,
  });

  return result;
}
