import { AttendanceMethod, AttendanceStatus, Prisma } from "@prisma/client";
import { prisma } from "../../config/database";
import { AuthenticatedContext } from "../../middleware/tenantContext";
import { recordAuditLog } from "../../services/audit.service";
import { AppError } from "../../utils/apiResponse";
import { generateOpaqueToken, hashToken } from "../../utils/crypto";
import { resolveTrainerScopeId } from "../members/members.utils";
import {
  getDaysUntilInZone,
  getZonedDateParts,
  zonedEndOfDayUtc,
  zonedStartOfDayUtc,
} from "../memberships/membership.utils";
import {
  CheckInInput,
  CheckOutInput,
  ListAttendanceQuery,
  QrGenerateInput,
  QrRevokeInput,
  QrVerifyInput,
  UpdateAttendanceInput,
  UpdateAttendanceSettingsInput,
} from "./attendance.validation";

export function serializeAttendance(
  a: Prisma.AttendanceGetPayload<object> & {
    member?: { id: string; memberCode: string; fullName: string; phone: string; status: string };
    branch?: { id: string; code: string; name: string };
    recordedBy?: { id: string; fullName: string } | null;
    auditLogs?: Array<Prisma.AttendanceAuditLogGetPayload<object>>;
  }
) {
  return {
    id: a.id,
    organizationId: a.organizationId,
    branchId: a.branchId,
    branch: a.branch,
    memberId: a.memberId,
    member: a.member,
    attendanceDate: a.attendanceDate,
    checkInTime: a.checkInTime,
    checkOutTime: a.checkOutTime,
    durationMinutes: a.durationMinutes,
    method: a.method,
    checkOutMethod: a.checkOutMethod,
    deviceLabel: a.deviceLabel,
    status: a.status,
    overrideUsed: a.overrideUsed,
    recordedByUserId: a.recordedByUserId,
    recordedBy: a.recordedBy,
    manualReason: a.manualReason,
    notes: a.notes,
    cancelledAt: a.cancelledAt,
    cancelledByUserId: a.cancelledByUserId,
    cancelReason: a.cancelReason,
    ...(a.auditLogs ? { auditLogs: a.auditLogs } : {}),
    createdAt: a.createdAt,
    updatedAt: a.updatedAt,
  };
}

export async function getOrDefaultAttendanceSettings(organizationId: string) {
  const existing = await prisma.attendanceSettings.findUnique({
    where: { organizationId },
  });
  if (existing) return existing;

  return {
    organizationId,
    gracePeriodDays: 0,
    allowExpiredOverride: false,
    allowFrozenCheckIn: false,
    allowPendingPaymentCheckIn: false,
    enforceBranchMatch: true,
    requireBranchSpecificQr: false,
    autoCheckoutHours: 12,
    maxOccupancyPerBranch: 250,
    lowAttendanceInactiveDays: 14,
    declineDropPctThreshold: 40,
    notifyOnCheckIn: true,
    notifyOnCheckOut: false,
    notifyOnRejectedCheckIn: true,
  };
}

export async function updateAttendanceSettings(
  caller: AuthenticatedContext,
  input: UpdateAttendanceSettingsInput,
  ipAddress?: string
) {
  const updated = await prisma.attendanceSettings.upsert({
    where: { organizationId: caller.organizationId },
    update: input,
    create: {
      organizationId: caller.organizationId,
      ...input,
    },
  });

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "ATTENDANCE_SETTINGS_UPDATED",
    targetType: "AttendanceSettings",
    targetId: updated.id,
    metadata: { updatedFields: Object.keys(input) },
    ipAddress,
  });

  return updated;
}

async function emitRejectedAttendanceEvent(params: {
  organizationId: string;
  memberId: string;
  actorUserId?: string;
  reason: string;
  notifyOnRejected: boolean;
  ipAddress?: string;
}) {
  await prisma.attendanceAuditLog.create({
    data: {
      organizationId: params.organizationId,
      memberId: params.memberId,
      actorUserId: params.actorUserId ?? null,
      action: "REJECTED",
      reason: params.reason,
      ipAddress: params.ipAddress ?? null,
    },
  });

  if (params.notifyOnRejected) {
    await prisma.notification.create({
      data: {
        organizationId: params.organizationId,
        title: "Check-in Rejected",
        description: params.reason,
        type: "WARNING",
        href: `/attendance/${params.memberId}`,
      },
    });
  }
}

async function performCheckInCore(params: {
  caller: AuthenticatedContext;
  memberId: string;
  branchId?: string;
  method: AttendanceMethod;
  deviceLabel?: string | null;
  overrideUsed: boolean;
  manualReason?: string;
  notes?: string | null;
  checkInTime: Date;
  qrCredentialId?: string;
  ipAddress?: string;
}) {
  const { caller } = params;
  const [org, settings, member] = await Promise.all([
    prisma.organization.findFirst({
      where: { id: caller.organizationId, deletedAt: null },
      select: { id: true, timezone: true },
    }),
    getOrDefaultAttendanceSettings(caller.organizationId),
    prisma.member.findFirst({
      where: {
        id: params.memberId,
        organizationId: caller.organizationId,
        deletedAt: null,
      },
      include: {
        memberships: {
          orderBy: [{ createdAt: "desc" }],
          include: { membershipPlan: true },
        },
      },
    }),
  ]);

  if (!org) throw new AppError("Organization not found", 404);
  if (!member) throw new AppError("Member not found in your organization", 404);

  const targetBranchId = params.branchId ?? member.branchId;
  if (!caller.allBranchesAccess && !caller.branchIds.includes(targetBranchId)) {
    throw new AppError("Forbidden: you do not have access to this branch", 403);
  }

  const branch = await prisma.branch.findFirst({
    where: { id: targetBranchId, organizationId: caller.organizationId, deletedAt: null },
    select: { id: true, name: true },
  });
  if (!branch) throw new AppError("Branch not found in your organization", 404);

  // Account status validation
  if (
    member.status === "ARCHIVED" ||
    member.status === "SUSPENDED" ||
    member.status === "INACTIVE"
  ) {
    const reason = `Member account (${member.memberCode}) is ${member.status}`;
    await emitRejectedAttendanceEvent({
      organizationId: caller.organizationId,
      memberId: member.id,
      actorUserId: caller.userId,
      reason,
      notifyOnRejected: settings.notifyOnRejectedCheckIn,
      ipAddress: params.ipAddress,
    });
    throw new AppError(reason, 403);
  }

  // Resolve primary membership
  const preferredOrder = ["ACTIVE", "FROZEN", "PENDING_PAYMENT", "EXPIRED", "CANCELLED"];
  const sortedMemberships = [...member.memberships].sort((a, b) => {
    const idxA = preferredOrder.indexOf(a.status);
    const idxB = preferredOrder.indexOf(b.status);
    if (idxA !== idxB) return idxA - idxB;
    return b.endDate.getTime() - a.endDate.getTime();
  });
  const activeMs = sortedMemberships[0];

  if (!activeMs) {
    const reason = `Member (${member.memberCode}) does not have a valid membership`;
    await emitRejectedAttendanceEvent({
      organizationId: caller.organizationId,
      memberId: member.id,
      actorUserId: caller.userId,
      reason,
      notifyOnRejected: settings.notifyOnRejectedCheckIn,
      ipAddress: params.ipAddress,
    });
    throw new AppError(reason, 400);
  }

  if (activeMs.status === "FROZEN" && !settings.allowFrozenCheckIn && !params.overrideUsed) {
    const reason = "Check-in rejected: member's membership is currently FROZEN";
    await emitRejectedAttendanceEvent({
      organizationId: caller.organizationId,
      memberId: member.id,
      actorUserId: caller.userId,
      reason,
      notifyOnRejected: settings.notifyOnRejectedCheckIn,
      ipAddress: params.ipAddress,
    });
    throw new AppError(reason, 400);
  }

  if (
    activeMs.status === "PENDING_PAYMENT" &&
    !settings.allowPendingPaymentCheckIn &&
    !params.overrideUsed
  ) {
    const reason = "Check-in rejected: membership payment is PENDING_PAYMENT";
    await emitRejectedAttendanceEvent({
      organizationId: caller.organizationId,
      memberId: member.id,
      actorUserId: caller.userId,
      reason,
      notifyOnRejected: settings.notifyOnRejectedCheckIn,
      ipAddress: params.ipAddress,
    });
    throw new AppError(reason, 400);
  }

  if (activeMs.status === "CANCELLED") {
    const reason = "Check-in rejected: membership is CANCELLED";
    await emitRejectedAttendanceEvent({
      organizationId: caller.organizationId,
      memberId: member.id,
      actorUserId: caller.userId,
      reason,
      notifyOnRejected: settings.notifyOnRejectedCheckIn,
      ipAddress: params.ipAddress,
    });
    throw new AppError(reason, 400);
  }

  // Expiry & grace period validation in organization timezone
  const tz = org.timezone || "Asia/Kolkata";
  const checkInParts = getZonedDateParts(params.checkInTime, tz);
  const attendanceDate = zonedStartOfDayUtc(
    checkInParts.year,
    checkInParts.month,
    checkInParts.day,
    tz
  );
  const attendanceDayEnd = zonedEndOfDayUtc(
    checkInParts.year,
    checkInParts.month,
    checkInParts.day,
    tz
  );

  // Positive when attendanceDate > ms.endDate
  const daysPastExpiry = getDaysUntilInZone(attendanceDate, activeMs.endDate, tz);
  const isExpired = activeMs.status === "EXPIRED" || daysPastExpiry > 0;
  if (isExpired) {
    const withinGrace = daysPastExpiry <= settings.gracePeriodDays;
    const allowedByOverride = params.overrideUsed && settings.allowExpiredOverride;
    if (!withinGrace && !allowedByOverride) {
      const reason = `Check-in rejected: membership expired on ${activeMs.endDate.toISOString().slice(0, 10)}`;
      await emitRejectedAttendanceEvent({
        organizationId: caller.organizationId,
        memberId: member.id,
        actorUserId: caller.userId,
        reason,
        notifyOnRejected: settings.notifyOnRejectedCheckIn,
        ipAddress: params.ipAddress,
      });
      throw new AppError(reason, 400);
    }
  }

  // Branch access validation for member's plan
  if (settings.enforceBranchMatch && targetBranchId !== activeMs.branchId) {
    const plan = activeMs.membershipPlan;
    const allBranches = plan.accessScope === "All Branches" && plan.allowedBranchIds.length === 0;
    const explicitlyAllowed = plan.allowedBranchIds.includes(targetBranchId);
    if (!allBranches && !explicitlyAllowed && !params.overrideUsed) {
      const reason = `Check-in rejected: member's plan (${plan.name}) does not include branch ${branch.name}`;
      await emitRejectedAttendanceEvent({
        organizationId: caller.organizationId,
        memberId: member.id,
        actorUserId: caller.userId,
        reason,
        notifyOnRejected: settings.notifyOnRejectedCheckIn,
        ipAddress: params.ipAddress,
      });
      throw new AppError(reason, 403);
    }
  }

  try {
    const created = await prisma.$transaction(
      async (tx) => {
        // Serialize concurrent check-in requests for the same member
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"att:" + member.id}))`;

        const activeSession = await tx.attendance.findFirst({
          where: {
            organizationId: caller.organizationId,
            memberId: member.id,
            status: "CHECKED_IN",
          },
          select: { id: true, checkInTime: true, branchId: true },
        });
        if (activeSession) {
          throw new AppError(
            "Member is already checked in and must check out before checking in again",
            409
          );
        }

        if (activeMs.membershipPlan.maxAttendancePerDay) {
          const visitsToday = await tx.attendance.count({
            where: {
              organizationId: caller.organizationId,
              memberId: member.id,
              status: { in: ["CHECKED_IN", "CHECKED_OUT", "GRANTED"] },
              checkInTime: { gte: attendanceDate, lte: attendanceDayEnd },
            },
          });
          if (visitsToday >= activeMs.membershipPlan.maxAttendancePerDay && !params.overrideUsed) {
            throw new AppError(
              `Daily check-in limit (${activeMs.membershipPlan.maxAttendancePerDay}) reached for this plan`,
              400
            );
          }
        }

        const attendance = await tx.attendance.create({
          data: {
            organizationId: caller.organizationId,
            branchId: targetBranchId,
            memberId: member.id,
            attendanceDate,
            checkInTime: params.checkInTime,
            method: params.method,
            deviceLabel: params.deviceLabel ?? null,
            status: AttendanceStatus.CHECKED_IN,
            overrideUsed: params.overrideUsed,
            recordedByUserId: caller.userId,
            manualReason: params.manualReason ?? null,
            notes: params.notes ?? null,
          },
          include: {
            member: { select: { id: true, memberCode: true, fullName: true, phone: true, status: true } },
            branch: { select: { id: true, code: true, name: true } },
            recordedBy: { select: { id: true, fullName: true } },
          },
        });

        await tx.member.update({
          where: { id: member.id },
          data: { lastVisitAt: params.checkInTime },
        });

        if (params.qrCredentialId) {
          await tx.memberQrCredential.update({
            where: { id: params.qrCredentialId },
            data: { lastUsedAt: params.checkInTime },
          });
        }

        await tx.attendanceAuditLog.create({
          data: {
            organizationId: caller.organizationId,
            attendanceId: attendance.id,
            memberId: member.id,
            actorUserId: caller.userId,
            action: params.overrideUsed
              ? "OVERRIDE_USED"
              : params.method === "MANUAL" || params.method === "MANUAL_DESK"
                ? "MANUAL_CHECKED_IN"
                : "CHECKED_IN",
            reason: params.manualReason ?? (params.overrideUsed ? "Staff override" : null),
            newData: {
              branchId: targetBranchId,
              method: params.method,
              checkInTime: params.checkInTime.toISOString(),
            },
            ipAddress: params.ipAddress ?? null,
          },
        });

        await tx.memberActivity.create({
          data: {
            organizationId: caller.organizationId,
            branchId: targetBranchId,
            memberId: member.id,
            actorUserId: caller.userId,
            type: "ATTENDANCE_CHECK_IN",
            title: `Checked in at ${branch.name}`,
            description: `Method: ${params.method}${params.manualReason ? ` (${params.manualReason})` : ""}`,
            metadata: { attendanceId: attendance.id, method: params.method },
          },
        });

        if (settings.notifyOnCheckIn) {
          await tx.notification.create({
            data: {
              organizationId: caller.organizationId,
              title: "Member Check-in",
              description: `${member.fullName} (${member.memberCode}) checked in at ${branch.name}`,
              type: "SUCCESS",
              href: `/attendance/${member.id}`,
            },
          });
        }

        return attendance;
      },
      { timeout: 30000, maxWait: 15000 }
    );

    await recordAuditLog({
      organizationId: caller.organizationId,
      actorUserId: caller.userId,
      action: "ATTENDANCE_CHECK_IN",
      targetType: "Attendance",
      targetId: created.id,
      metadata: { memberId: member.id, branchId: targetBranchId, method: params.method },
      ipAddress: params.ipAddress,
    });

    return serializeAttendance(created);
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      throw new AppError(
        "Member is already checked in and must check out before checking in again",
        409
      );
    }
    throw err;
  }
}

export async function checkInMember(
  caller: AuthenticatedContext,
  input: CheckInInput,
  ipAddress?: string
) {
  let memberId = input.memberId;
  if (!memberId && input.memberCode) {
    const found = await prisma.member.findUnique({
      where: {
        organizationId_memberCode: {
          organizationId: caller.organizationId,
          memberCode: input.memberCode,
        },
      },
      select: { id: true },
    });
    if (!found) {
      throw new AppError(`Member '${input.memberCode}' not found in your organization`, 404);
    }
    memberId = found.id;
  }

  return performCheckInCore({
    caller,
    memberId: memberId!,
    branchId: input.branchId,
    method: input.method,
    deviceLabel: input.deviceLabel,
    overrideUsed: input.overrideUsed,
    manualReason: input.manualReason,
    notes: input.notes,
    checkInTime: input.checkInTime ? new Date(input.checkInTime) : new Date(),
    ipAddress,
  });
}

export async function checkOutMember(
  caller: AuthenticatedContext,
  input: CheckOutInput,
  ipAddress?: string
) {
  const settings = await getOrDefaultAttendanceSettings(caller.organizationId);
  const checkOutTime = input.checkOutTime ? new Date(input.checkOutTime) : new Date();

  const updated = await prisma.$transaction(
    async (tx) => {
      const active = await tx.attendance.findFirst({
        where: {
          organizationId: caller.organizationId,
          ...(input.attendanceId ? { id: input.attendanceId } : { memberId: input.memberId }),
          status: "CHECKED_IN",
        },
        include: {
          member: { select: { id: true, memberCode: true, fullName: true } },
          branch: { select: { id: true, name: true } },
        },
        orderBy: { checkInTime: "desc" },
      });

      if (!active) {
        throw new AppError("No active check-in session found to check out", 400);
      }
      if (!caller.allBranchesAccess && !caller.branchIds.includes(active.branchId)) {
        throw new AppError("Forbidden: attendance belongs to an unassigned branch", 403);
      }
      if (checkOutTime < active.checkInTime) {
        throw new AppError("checkOutTime cannot be earlier than checkInTime", 400);
      }

      const durationMinutes = Math.max(
        0,
        Math.round((checkOutTime.getTime() - active.checkInTime.getTime()) / 60000)
      );

      const saved = await tx.attendance.update({
        where: { id: active.id },
        data: {
          status: AttendanceStatus.CHECKED_OUT,
          checkOutTime,
          checkOutMethod: input.method,
          durationMinutes,
          ...(input.notes !== undefined ? { notes: input.notes } : {}),
        },
        include: {
          member: { select: { id: true, memberCode: true, fullName: true, phone: true, status: true } },
          branch: { select: { id: true, code: true, name: true } },
          recordedBy: { select: { id: true, fullName: true } },
        },
      });

      await tx.attendanceAuditLog.create({
        data: {
          organizationId: caller.organizationId,
          attendanceId: saved.id,
          memberId: active.memberId,
          actorUserId: caller.userId,
          action: "CHECKED_OUT",
          newData: {
            checkOutTime: checkOutTime.toISOString(),
            durationMinutes,
            checkOutMethod: input.method,
          },
          ipAddress: ipAddress ?? null,
        },
      });

      await tx.memberActivity.create({
        data: {
          organizationId: caller.organizationId,
          branchId: active.branchId,
          memberId: active.memberId,
          actorUserId: caller.userId,
          type: "ATTENDANCE_CHECK_OUT",
          title: `Checked out from ${active.branch.name}`,
          description: `Workout duration: ${durationMinutes} mins`,
          metadata: { attendanceId: saved.id, durationMinutes },
        },
      });

      if (settings.notifyOnCheckOut) {
        await tx.notification.create({
          data: {
            organizationId: caller.organizationId,
            title: "Member Check-out",
            description: `${active.member.fullName} checked out (${durationMinutes} mins)`,
            type: "INFO",
            href: `/attendance/${active.memberId}`,
          },
        });
      }

      return saved;
    },
    { timeout: 30000, maxWait: 15000 }
  );

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "ATTENDANCE_CHECK_OUT",
    targetType: "Attendance",
    targetId: updated.id,
    metadata: { durationMinutes: updated.durationMinutes },
    ipAddress,
  });

  return serializeAttendance(updated);
}

// -----------------------------------------------------------------------------
// QR CREDENTIAL MANAGEMENT & VERIFICATION
// -----------------------------------------------------------------------------

export async function generateQrCredential(
  caller: AuthenticatedContext,
  input: QrGenerateInput,
  allowReplace = false,
  ipAddress?: string
) {
  const member = await prisma.member.findFirst({
    where: {
      id: input.memberId,
      organizationId: caller.organizationId,
      deletedAt: null,
      status: { not: "ARCHIVED" },
    },
    select: { id: true, branchId: true, memberCode: true },
  });
  if (!member) throw new AppError("Member not found in your organization", 404);
  if (!caller.allBranchesAccess && !caller.branchIds.includes(member.branchId)) {
    throw new AppError("Forbidden: member belongs to an unassigned branch", 403);
  }

  if (input.branchId) {
    if (!caller.allBranchesAccess && !caller.branchIds.includes(input.branchId)) {
      throw new AppError("Forbidden: you do not have access to this branch", 403);
    }
    const branch = await prisma.branch.findFirst({
      where: { id: input.branchId, organizationId: caller.organizationId, deletedAt: null },
      select: { id: true },
    });
    if (!branch) throw new AppError("Branch not found in your organization", 404);
  }

  const rawSecret = generateOpaqueToken(32);
  const tokenHash = hashToken(rawSecret);
  const expiresAt = input.expiresInDays
    ? new Date(Date.now() + input.expiresInDays * 24 * 60 * 60 * 1000)
    : null;

  const created = await prisma.$transaction(
    async (tx) => {
      const existingActive = await tx.memberQrCredential.findFirst({
        where: {
          organizationId: caller.organizationId,
          memberId: member.id,
          isActive: true,
        },
        select: { id: true },
      });

      if (existingActive && !allowReplace) {
        throw new AppError(
          "Member already has an active QR credential; use /qr/regenerate to rotate it",
          409
        );
      }

      if (existingActive && allowReplace) {
        await tx.memberQrCredential.updateMany({
          where: {
            organizationId: caller.organizationId,
            memberId: member.id,
            isActive: true,
          },
          data: {
            isActive: false,
            revokedAt: new Date(),
            revokedByUserId: caller.userId,
            revokeReason: "Regenerated",
          },
        });
      }

      return tx.memberQrCredential.create({
        data: {
          organizationId: caller.organizationId,
          memberId: member.id,
          branchId: input.branchId ?? null,
          tokenHash,
          tokenPrefix: rawSecret.slice(0, 8),
          isActive: true,
          expiresAt,
          createdByUserId: caller.userId,
        },
      });
    },
    { timeout: 25000, maxWait: 10000 }
  );

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: allowReplace ? "QR_CREDENTIAL_REGENERATED" : "QR_CREDENTIAL_GENERATED",
    targetType: "MemberQrCredential",
    targetId: created.id,
    metadata: { memberId: member.id, branchId: created.branchId },
    ipAddress,
  });

  // Never include member personal info in QR payload
  return {
    credentialId: created.id,
    memberId: created.memberId,
    branchId: created.branchId,
    tokenPrefix: created.tokenPrefix,
    qrToken: `PFQR:${rawSecret}`,
    expiresAt: created.expiresAt,
    isActive: created.isActive,
  };
}

export async function revokeQrCredential(
  caller: AuthenticatedContext,
  input: QrRevokeInput,
  ipAddress?: string
) {
  if (input.memberId) {
    const member = await prisma.member.findFirst({
      where: { id: input.memberId, organizationId: caller.organizationId },
      select: { id: true, branchId: true },
    });
    if (!member) throw new AppError("Member not found in your organization", 404);
    if (!caller.allBranchesAccess && !caller.branchIds.includes(member.branchId)) {
      throw new AppError("Forbidden: member belongs to an unassigned branch", 403);
    }
  }

  const res = await prisma.memberQrCredential.updateMany({
    where: {
      organizationId: caller.organizationId,
      isActive: true,
      ...(input.credentialId ? { id: input.credentialId } : { memberId: input.memberId }),
    },
    data: {
      isActive: false,
      revokedAt: new Date(),
      revokedByUserId: caller.userId,
      revokeReason: input.reason,
    },
  });

  if (res.count === 0) {
    throw new AppError("No active QR credential found to revoke", 404);
  }

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "QR_CREDENTIAL_REVOKED",
    targetType: "MemberQrCredential",
    targetId: input.credentialId ?? input.memberId ?? undefined,
    metadata: { count: res.count, reason: input.reason },
    ipAddress,
  });

  return { revokedCount: res.count };
}

export async function verifyQrCheckIn(
  caller: AuthenticatedContext,
  input: QrVerifyInput,
  ipAddress?: string
) {
  const rawSecret = input.qrToken.startsWith("PFQR:")
    ? input.qrToken.slice(5).trim()
    : input.qrToken.trim();
  const tokenHash = hashToken(rawSecret);

  const [credential, settings] = await Promise.all([
    prisma.memberQrCredential.findFirst({
      where: { tokenHash, organizationId: caller.organizationId },
    }),
    getOrDefaultAttendanceSettings(caller.organizationId),
  ]);

  if (!credential) {
    throw new AppError("Invalid QR credential", 401);
  }
  if (!credential.isActive || credential.revokedAt) {
    throw new AppError("QR credential has been revoked", 401);
  }
  if (credential.expiresAt && credential.expiresAt < new Date()) {
    throw new AppError("QR credential has expired", 401);
  }

  const scanBranchId = input.branchId ?? credential.branchId ?? undefined;
  if ((credential.branchId || settings.requireBranchSpecificQr) && credential.branchId) {
    if (!scanBranchId || credential.branchId !== scanBranchId) {
      throw new AppError("QR credential is not valid for this branch", 403);
    }
  }

  return performCheckInCore({
    caller,
    memberId: credential.memberId,
    branchId: scanBranchId,
    method: AttendanceMethod.QR_CODE,
    deviceLabel: input.deviceLabel ?? "QR Scanner",
    overrideUsed: input.overrideUsed,
    checkInTime: new Date(),
    qrCredentialId: credential.id,
    ipAddress,
  });
}

// -----------------------------------------------------------------------------
// QUERYING, EDITING & CANCELLATION
// -----------------------------------------------------------------------------

export async function listAttendance(
  caller: AuthenticatedContext,
  query: ListAttendanceQuery
) {
  if (query.branchId && !caller.allBranchesAccess && !caller.branchIds.includes(query.branchId)) {
    throw new AppError("Forbidden: you do not have access to this branch", 403);
  }

  const trainerScopeId = await resolveTrainerScopeId(caller);

  const where: Prisma.AttendanceWhereInput = {
    organizationId: caller.organizationId,
    ...(query.memberId ? { memberId: query.memberId } : {}),
    ...(query.method ? { method: query.method } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.branchId
      ? { branchId: query.branchId }
      : caller.allBranchesAccess
        ? {}
        : { branchId: { in: caller.branchIds } }),
    ...(trainerScopeId ? { member: { assignedTrainerId: trainerScopeId } } : {}),
  };

  if (query.dateFrom || query.dateTo) {
    where.checkInTime = {
      ...(query.dateFrom ? { gte: new Date(query.dateFrom) } : {}),
      ...(query.dateTo ? { lte: new Date(query.dateTo) } : {}),
    };
  }

  if (query.q) {
    where.OR = [
      { member: { fullName: { contains: query.q, mode: "insensitive" } } },
      { member: { memberCode: { contains: query.q, mode: "insensitive" } } },
      { member: { phone: { contains: query.q, mode: "insensitive" } } },
    ];
  }

  const skip = (query.page - 1) * query.limit;
  const [total, items] = await Promise.all([
    prisma.attendance.count({ where }),
    prisma.attendance.findMany({
      where,
      include: {
        member: { select: { id: true, memberCode: true, fullName: true, phone: true, status: true } },
        branch: { select: { id: true, code: true, name: true } },
        recordedBy: { select: { id: true, fullName: true } },
      },
      orderBy: { [query.sortBy]: query.sortOrder },
      skip,
      take: query.limit,
    }),
  ]);

  return {
    items: items.map(serializeAttendance),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function getTodayAttendance(caller: AuthenticatedContext, branchId?: string) {
  if (branchId && !caller.allBranchesAccess && !caller.branchIds.includes(branchId)) {
    throw new AppError("Forbidden: you do not have access to this branch", 403);
  }
  const org = await prisma.organization.findFirst({
    where: { id: caller.organizationId },
    select: { timezone: true },
  });
  const tz = org?.timezone ?? "Asia/Kolkata";
  const parts = getZonedDateParts(new Date(), tz);
  const start = zonedStartOfDayUtc(parts.year, parts.month, parts.day, tz);
  const end = zonedEndOfDayUtc(parts.year, parts.month, parts.day, tz);

  const scopeWhere: Prisma.AttendanceWhereInput = {
    organizationId: caller.organizationId,
    ...(branchId
      ? { branchId }
      : caller.allBranchesAccess
        ? {}
        : { branchId: { in: caller.branchIds } }),
    checkInTime: { gte: start, lte: end },
  };

  const [records, currentlyInsideCount] = await Promise.all([
    prisma.attendance.findMany({
      where: scopeWhere,
      include: {
        member: { select: { id: true, memberCode: true, fullName: true, phone: true, status: true } },
        branch: { select: { id: true, code: true, name: true } },
        recordedBy: { select: { id: true, fullName: true } },
      },
      orderBy: { checkInTime: "desc" },
    }),
    prisma.attendance.count({
      where: {
        organizationId: caller.organizationId,
        ...(branchId
          ? { branchId }
          : caller.allBranchesAccess
            ? {}
            : { branchId: { in: caller.branchIds } }),
        status: "CHECKED_IN",
      },
    }),
  ]);

  return {
    timezone: tz,
    date: `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`,
    totalCheckInsToday: records.filter((r) => r.status !== "CANCELLED").length,
    currentlyCheckedIn: currentlyInsideCount,
    checkedOutToday: records.filter((r) => r.status === "CHECKED_OUT").length,
    records: records.map(serializeAttendance),
  };
}

export async function getAttendanceById(caller: AuthenticatedContext, attendanceId: string) {
  const trainerScopeId = await resolveTrainerScopeId(caller);
  const record = await prisma.attendance.findFirst({
    where: { id: attendanceId, organizationId: caller.organizationId },
    include: {
      member: {
        select: {
          id: true,
          memberCode: true,
          fullName: true,
          phone: true,
          status: true,
          assignedTrainerId: true,
        },
      },
      branch: { select: { id: true, code: true, name: true } },
      recordedBy: { select: { id: true, fullName: true } },
      auditLogs: { orderBy: { createdAt: "desc" } },
    },
  });

  if (!record) throw new AppError("Attendance record not found", 404);
  if (!caller.allBranchesAccess && !caller.branchIds.includes(record.branchId)) {
    throw new AppError("Forbidden: attendance belongs to an unassigned branch", 403);
  }
  if (trainerScopeId && record.member.assignedTrainerId !== trainerScopeId) {
    throw new AppError("Forbidden: trainer cannot access unassigned member attendance", 403);
  }

  return serializeAttendance(record);
}

export async function updateAttendanceRecord(
  caller: AuthenticatedContext,
  attendanceId: string,
  input: UpdateAttendanceInput,
  ipAddress?: string
) {
  const existing = await getAttendanceById(caller, attendanceId);
  if (existing.status === "CANCELLED") {
    throw new AppError("Cancelled attendance records cannot be modified", 409);
  }

  if (input.branchId && !caller.allBranchesAccess && !caller.branchIds.includes(input.branchId)) {
    throw new AppError("Forbidden: you do not have access to the target branch", 403);
  }
  if (input.branchId) {
    const br = await prisma.branch.findFirst({
      where: { id: input.branchId, organizationId: caller.organizationId, deletedAt: null },
      select: { id: true },
    });
    if (!br) throw new AppError("Target branch not found in your organization", 404);
  }

  const nextCheckIn = input.checkInTime ? new Date(input.checkInTime) : existing.checkInTime;
  const nextCheckOut =
    input.checkOutTime !== undefined
      ? input.checkOutTime
        ? new Date(input.checkOutTime)
        : null
      : existing.checkOutTime;

  if (nextCheckOut && nextCheckOut < nextCheckIn) {
    throw new AppError("checkOutTime cannot be earlier than checkInTime", 400);
  }

  const nextDuration = nextCheckOut
    ? Math.max(0, Math.round((nextCheckOut.getTime() - nextCheckIn.getTime()) / 60000))
    : null;
  const nextStatus: AttendanceStatus = nextCheckOut ? "CHECKED_OUT" : "CHECKED_IN";

  const updated = await prisma.$transaction(
    async (tx) => {
      const saved = await tx.attendance.update({
        where: { id: existing.id },
        data: {
          ...(input.branchId !== undefined ? { branchId: input.branchId } : {}),
          checkInTime: nextCheckIn,
          checkOutTime: nextCheckOut,
          durationMinutes: nextDuration,
          status: nextStatus,
          ...(input.method !== undefined ? { method: input.method } : {}),
          ...(input.checkOutMethod !== undefined ? { checkOutMethod: input.checkOutMethod } : {}),
          ...(input.notes !== undefined ? { notes: input.notes } : {}),
        },
        include: {
          member: { select: { id: true, memberCode: true, fullName: true, phone: true, status: true } },
          branch: { select: { id: true, code: true, name: true } },
          recordedBy: { select: { id: true, fullName: true } },
        },
      });

      await tx.attendanceAuditLog.create({
        data: {
          organizationId: caller.organizationId,
          attendanceId: saved.id,
          memberId: saved.memberId,
          actorUserId: caller.userId,
          action: "EDITED",
          reason: input.reason,
          previousData: {
            checkInTime: existing.checkInTime,
            checkOutTime: existing.checkOutTime,
            branchId: existing.branchId,
            status: existing.status,
          },
          newData: {
            checkInTime: saved.checkInTime,
            checkOutTime: saved.checkOutTime,
            branchId: saved.branchId,
            status: saved.status,
          },
          ipAddress: ipAddress ?? null,
        },
      });

      return saved;
    },
    { timeout: 25000, maxWait: 10000 }
  );

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "ATTENDANCE_EDITED",
    targetType: "Attendance",
    targetId: updated.id,
    metadata: { reason: input.reason },
    ipAddress,
  });

  return serializeAttendance(updated);
}

export async function cancelAttendanceRecord(
  caller: AuthenticatedContext,
  attendanceId: string,
  reason: string,
  ipAddress?: string
) {
  const existing = await getAttendanceById(caller, attendanceId);
  if (existing.status === "CANCELLED") {
    throw new AppError("Attendance record is already cancelled", 409);
  }

  const cancelled = await prisma.$transaction(
    async (tx) => {
      const saved = await tx.attendance.update({
        where: { id: existing.id },
        data: {
          status: AttendanceStatus.CANCELLED,
          cancelledAt: new Date(),
          cancelledByUserId: caller.userId,
          cancelReason: reason,
        },
        include: {
          member: { select: { id: true, memberCode: true, fullName: true, phone: true, status: true } },
          branch: { select: { id: true, code: true, name: true } },
          recordedBy: { select: { id: true, fullName: true } },
        },
      });

      await tx.attendanceAuditLog.create({
        data: {
          organizationId: caller.organizationId,
          attendanceId: saved.id,
          memberId: saved.memberId,
          actorUserId: caller.userId,
          action: "CANCELLED",
          reason,
          previousData: { status: existing.status },
          newData: { status: "CANCELLED" },
          ipAddress: ipAddress ?? null,
        },
      });

      return saved;
    },
    { timeout: 25000, maxWait: 10000 }
  );

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "ATTENDANCE_CANCELLED",
    targetType: "Attendance",
    targetId: cancelled.id,
    metadata: { reason },
    ipAddress,
  });

  return serializeAttendance(cancelled);
}
