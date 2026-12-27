import { Prisma } from "@prisma/client";
import { prisma } from "../../config/database";
import { SYSTEM_ROLE_SLUGS } from "../rbac/permissions";
import { AuthenticatedContext } from "../../middleware/tenantContext";
import { AppError } from "../../utils/apiResponse";

export function canViewSensitiveMemberData(caller: AuthenticatedContext): boolean {
  return (
    caller.roles.includes(SYSTEM_ROLE_SLUGS.SUPER_ADMIN) ||
    caller.roles.includes(SYSTEM_ROLE_SLUGS.GYM_OWNER) ||
    caller.permissions.includes("members.view_sensitive")
  );
}

/**
 * Resolves trainer-only member scoping: if the caller ONLY holds the TRAINER role
 * and matches a Trainer record in the organization, restrict them to their assigned clients.
 */
export async function resolveTrainerScopeId(
  caller: AuthenticatedContext
): Promise<string | null> {
  const nonTrainerRoles = caller.roles.filter((r) => r !== SYSTEM_ROLE_SLUGS.TRAINER);
  if (nonTrainerRoles.length > 0) {
    return null;
  }

  const trainer = await prisma.trainer.findFirst({
    where: {
      organizationId: caller.organizationId,
      email: caller.email,
      deletedAt: null,
    },
    select: { id: true },
  });

  return trainer?.id ?? null;
}

export function splitFullName(fullName?: string, firstName?: string, lastName?: string | null) {
  if (firstName) {
    const cleanFirst = firstName.trim();
    const cleanLast = lastName ? lastName.trim() : null;
    const computedFull = fullName?.trim() || [cleanFirst, cleanLast].filter(Boolean).join(" ");
    return { firstName: cleanFirst, lastName: cleanLast, fullName: computedFull };
  }

  const trimmed = (fullName ?? "").trim();
  const spaceIdx = trimmed.indexOf(" ");
  if (spaceIdx === -1) {
    return { firstName: trimmed, lastName: null, fullName: trimmed };
  }
  return {
    firstName: trimmed.slice(0, spaceIdx),
    lastName: trimmed.slice(spaceIdx + 1).trim() || null,
    fullName: trimmed,
  };
}

export async function generateNextMemberCode(
  tx: Prisma.TransactionClient,
  organizationId: string
): Promise<string> {
  const count = await tx.member.count({ where: { organizationId } });
  const candidateNum = 1001 + count;

  for (let attempt = 0; attempt < 20; attempt++) {
    const code = `MEM-${candidateNum + attempt}`;
    const exists = await tx.member.findUnique({
      where: { organizationId_memberCode: { organizationId, memberCode: code } },
      select: { id: true },
    });
    if (!exists) return code;
  }

  return `MEM-${Date.now().toString().slice(-6)}`;
}

export async function assertNoDuplicateActiveMember(
  tx: Prisma.TransactionClient,
  params: {
    organizationId: string;
    phone?: string;
    email?: string | null;
    excludeMemberId?: string;
    enforcePhone: boolean;
    enforceEmail: boolean;
  }
) {
  if (params.enforcePhone && params.phone) {
    const dupPhone = await tx.member.findFirst({
      where: {
        organizationId: params.organizationId,
        phone: params.phone,
        deletedAt: null,
        status: { not: "ARCHIVED" },
        ...(params.excludeMemberId ? { id: { not: params.excludeMemberId } } : {}),
      },
      select: { id: true, memberCode: true },
    });
    if (dupPhone) {
      throw new AppError(
        `An active member (${dupPhone.memberCode}) with this phone number already exists`,
        409
      );
    }
  }

  if (params.enforceEmail && params.email) {
    const dupEmail = await tx.member.findFirst({
      where: {
        organizationId: params.organizationId,
        email: { equals: params.email, mode: "insensitive" },
        deletedAt: null,
        status: { not: "ARCHIVED" },
        ...(params.excludeMemberId ? { id: { not: params.excludeMemberId } } : {}),
      },
      select: { id: true, memberCode: true },
    });
    if (dupEmail) {
      throw new AppError(
        `An active member (${dupEmail.memberCode}) with this email address already exists`,
        409
      );
    }
  }
}

export interface MemberBiometricStatusSummary {
  photoRegistered: boolean;
  fingerprintRegistered: boolean;
  fingerprintCount: number;
  faceRegistered: boolean;
  consentGiven: boolean;
}

export function serializeMember(
  member: Prisma.MemberGetPayload<object> & {
    branch?: { id: string; name: string; code: string } | null;
    assignedTrainer?: { id: string; fullName: string; specialty: string; employeeCode: string } | null;
    memberships?: unknown[];
    pendingDueInr?: number;
    totalPaidInr?: number;
    biometricStatus?: MemberBiometricStatusSummary;
  },
  canViewSensitive: boolean
) {
  const { firstName, lastName, fullName } = splitFullName(
    member.fullName,
    member.firstName ?? undefined,
    member.lastName
  );

  const biometricStatus: MemberBiometricStatusSummary = member.biometricStatus ?? {
    photoRegistered: Boolean(member.avatarUrl),
    fingerprintRegistered: false,
    fingerprintCount: 0,
    faceRegistered: false,
    consentGiven: Boolean(member.biometricConsentGiven),
  };

  return {
    id: member.id,
    memberCode: member.memberCode,
    organizationId: member.organizationId,
    branchId: member.branchId,
    branch: member.branch ?? undefined,
    assignedTrainerId: member.assignedTrainerId,
    assignedTrainer: member.assignedTrainer ?? undefined,
    firstName,
    lastName,
    fullName,
    avatarUrl: member.avatarUrl,
    biometricStatus,
    email: member.email,
    phone: member.phone,
    gender: member.gender,
    dateOfBirth: member.dateOfBirth,
    address: member.address,
    city: member.city,
    state: member.state,
    country: member.country,
    postalCode: member.postalCode,
    emergencyContact: member.emergencyContact,
    emergencyContactName: member.emergencyContactName,
    emergencyContactRelation: member.emergencyContactRelation,
    emergencyContactPhone: member.emergencyContactPhone,
    fitnessGoal: member.fitnessGoal,
    medicalNotes: canViewSensitive ? member.medicalNotes : null,
    medicalNotesRestricted: !canViewSensitive,
    tags: member.tags,
    source: member.source,
    status: member.status,
    joinDate: member.joinDate,
    lastVisitAt: member.lastVisitAt,
    notes: member.notes,
    ...(member.pendingDueInr !== undefined ? { pendingDueInr: member.pendingDueInr } : {}),
    ...(member.totalPaidInr !== undefined ? { totalPaidInr: member.totalPaidInr } : {}),
    ...(member.memberships ? { memberships: member.memberships } : {}),
    createdAt: member.createdAt,
    updatedAt: member.updatedAt,
    deletedAt: member.deletedAt,
  };
}
