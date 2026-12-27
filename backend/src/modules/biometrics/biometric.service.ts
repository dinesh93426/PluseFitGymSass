import crypto from "node:crypto";
import {
  AttendanceMethod,
  BiometricConnectionStatus,
  BiometricEnrollmentStatus,
  BiometricEventStatus,
  BiometricType,
  ConsentType,
  Prisma,
} from "@prisma/client";
import { prisma } from "../../config/database";
import { env } from "../../config/env";
import { AuthenticatedContext } from "../../middleware/tenantContext";
import { recordAuditLog } from "../../services/audit.service";
import { AppError } from "../../utils/apiResponse";
import {
  decryptSecret,
  encryptSecret,
  maskSecret,
  verifyMetaWebhookSignature,
} from "../../utils/encryption";
import { checkInMember } from "../attendance/attendance.service";
import { resolveTrainerScopeId } from "../members/members.utils";
import { SYSTEM_ROLE_SLUGS } from "../rbac/permissions";
import {
  computeBiometricLookupHash,
  computeCosineSimilarity,
  HARDWARE_COMPATIBILITY_MATRIX,
  normalizeDescriptorVector,
  validateFaceQualityAndLiveness,
} from "./biometric.providers";
import type {
  createBiometricDeviceSchema,
  deleteBiometricSchema,
  deviceWebhookEventSchema,
  enrollFaceSchema,
  enrollFingerprintSchema,
  faceIdentifyCheckInSchema,
  fingerprintScanCheckInSchema,
  listBiometricDevicesQuerySchema,
  listBiometricEventsQuerySchema,
  offlineBatchSyncSchema,
  recordBiometricConsentSchema,
  updateBiometricDeviceSchema,
} from "./biometric.validation";
import { z } from "zod";

type CreateDeviceInput = z.infer<typeof createBiometricDeviceSchema>;
type UpdateDeviceInput = z.infer<typeof updateBiometricDeviceSchema>;
type ListDevicesQuery = z.infer<typeof listBiometricDevicesQuerySchema>;
type ConsentInput = z.infer<typeof recordBiometricConsentSchema>;
type EnrollFingerprintInput = z.infer<typeof enrollFingerprintSchema>;
type EnrollFaceInput = z.infer<typeof enrollFaceSchema>;
type DeleteBiometricInput = z.infer<typeof deleteBiometricSchema>;
type FingerprintScanInput = z.infer<typeof fingerprintScanCheckInSchema>;
type FaceIdentifyInput = z.infer<typeof faceIdentifyCheckInSchema>;
type DeviceWebhookInput = z.infer<typeof deviceWebhookEventSchema>;
type OfflineBatchInput = z.infer<typeof offlineBatchSyncSchema>;
type ListEventsQuery = z.infer<typeof listBiometricEventsQuerySchema>;

const DEFAULT_CONSENT_TEXT =
  "I explicitly consent to VYQORA and my gym storing an encrypted biometric template (fingerprint reference and/or facial feature vector) strictly for gym attendance verification. Alternative QR / ID check-in remains available if I decline.";

function serializeDevice(d: {
  id: string;
  organizationId: string;
  branchId: string;
  deviceName: string;
  deviceType: string;
  vendor: string;
  deviceIdentifier: string;
  apiEndpoint: string | null;
  encryptedApiSecret: string | null;
  connectionStatus: string;
  isSimulationMode: boolean;
  lastSyncAt: Date | null;
  metadataJson: Prisma.JsonValue;
  createdAt: Date;
  updatedAt: Date;
  branch?: { id: string; name: string; code: string };
}) {
  return {
    id: d.id,
    organizationId: d.organizationId,
    branchId: d.branchId,
    branch: d.branch,
    deviceName: d.deviceName,
    deviceType: d.deviceType,
    vendor: d.vendor,
    deviceIdentifier: d.deviceIdentifier,
    apiEndpoint: d.apiEndpoint,
    hasApiSecret: Boolean(d.encryptedApiSecret),
    maskedApiSecret: d.encryptedApiSecret ? maskSecret(d.deviceIdentifier) : null,
    connectionStatus: d.connectionStatus,
    isSimulationMode: d.isSimulationMode,
    lastSyncAt: d.lastSyncAt,
    metadataJson: d.metadataJson,
    createdAt: d.createdAt,
    updatedAt: d.updatedAt,
  };
}

function serializeEnrollmentRedacted(e: {
  id: string;
  organizationId: string;
  branchId: string;
  memberId: string;
  enrollmentType: BiometricType;
  deviceId: string | null;
  fingerIndex: number | null;
  fingerLabel: string | null;
  sdkProvider: string;
  qualityScore: number | null;
  livenessVerified: boolean;
  enrollmentStatus: BiometricEnrollmentStatus;
  isSimulated: boolean;
  enrolledAt: Date;
  revokedAt: Date | null;
  updatedAt: Date;
  device?: { id: string; deviceName: string; vendor: string; connectionStatus: string } | null;
}) {
  return {
    id: e.id,
    organizationId: e.organizationId,
    branchId: e.branchId,
    memberId: e.memberId,
    enrollmentType: e.enrollmentType,
    deviceId: e.deviceId,
    device: e.device ?? undefined,
    fingerIndex: e.fingerIndex,
    fingerLabel: e.fingerLabel,
    sdkProvider: e.sdkProvider,
    qualityScore: e.qualityScore,
    livenessVerified: e.livenessVerified,
    enrollmentStatus: e.enrollmentStatus,
    isSimulated: e.isSimulated,
    enrolledAt: e.enrolledAt,
    revokedAt: e.revokedAt,
    updatedAt: e.updatedAt,
  };
}

function assertBranchPermission(caller: AuthenticatedContext, branchId: string) {
  if (!caller.allBranchesAccess && !caller.branchIds.includes(branchId)) {
    throw new AppError("Forbidden: you do not have access to this branch", 403);
  }
}

async function assertAuthorizedMemberForBiometrics(
  caller: AuthenticatedContext,
  memberId: string
) {
  const trainerScopeId = await resolveTrainerScopeId(caller);
  const member = await prisma.member.findFirst({
    where: {
      id: memberId,
      organizationId: caller.organizationId,
      deletedAt: null,
      status: { not: "ARCHIVED" },
    },
    include: {
      branch: { select: { id: true, name: true, code: true } },
      memberships: {
        orderBy: [{ createdAt: "desc" }],
        take: 1,
        include: { membershipPlan: { select: { id: true, name: true } } },
      },
    },
  });
  if (!member) throw new AppError("Member not found in your organization", 404);
  assertBranchPermission(caller, member.branchId);
  if (trainerScopeId && member.assignedTrainerId !== trainerScopeId) {
    throw new AppError("Forbidden: trainer cannot access unassigned member biometrics", 403);
  }
  return member;
}

export function getHardwareCompatibilityGuide() {
  return HARDWARE_COMPATIBILITY_MATRIX;
}

export async function listDevices(caller: AuthenticatedContext, query: ListDevicesQuery) {
  if (query.branchId) {
    assertBranchPermission(caller, query.branchId);
  }

  const devices = await prisma.biometricDevice.findMany({
    where: {
      organizationId: caller.organizationId,
      deletedAt: null,
      ...(query.branchId
        ? { branchId: query.branchId }
        : caller.allBranchesAccess
          ? {}
          : { branchId: { in: caller.branchIds } }),
      ...(query.deviceType ? { deviceType: query.deviceType } : {}),
    },
    include: { branch: { select: { id: true, name: true, code: true } } },
    orderBy: [{ createdAt: "desc" }],
  });

  return devices.map(serializeDevice);
}

export async function createDevice(
  caller: AuthenticatedContext,
  input: CreateDeviceInput,
  ipAddress?: string
) {
  assertBranchPermission(caller, input.branchId);

  const branch = await prisma.branch.findFirst({
    where: { id: input.branchId, organizationId: caller.organizationId, deletedAt: null },
    select: { id: true, name: true },
  });
  if (!branch) throw new AppError("Branch not found in your organization", 404);

  const dup = await prisma.biometricDevice.findFirst({
    where: {
      organizationId: caller.organizationId,
      branchId: input.branchId,
      deviceIdentifier: input.deviceIdentifier,
      deletedAt: null,
    },
    select: { id: true },
  });
  if (dup) {
    throw new AppError(
      `Device identifier '${input.deviceIdentifier}' is already registered in branch ${branch.name}`,
      409
    );
  }

  const isSim = input.vendor === "SIMULATION" ? true : input.isSimulationMode;
  const device = await prisma.biometricDevice.create({
    data: {
      organizationId: caller.organizationId,
      branchId: input.branchId,
      deviceName: input.deviceName,
      deviceType: input.deviceType,
      vendor: input.vendor,
      deviceIdentifier: input.deviceIdentifier,
      apiEndpoint: input.apiEndpoint ?? null,
      encryptedApiSecret: input.apiSecret ? encryptSecret(input.apiSecret) : null,
      connectionStatus: input.connectionStatus,
      isSimulationMode: isSim,
      lastSyncAt: input.connectionStatus === "ONLINE" ? new Date() : null,
      metadataJson: (input.metadataJson ?? {}) as Prisma.InputJsonValue,
    },
    include: { branch: { select: { id: true, name: true, code: true } } },
  });

  await prisma.biometricAuditLog.create({
    data: {
      organizationId: caller.organizationId,
      branchId: input.branchId,
      actorUserId: caller.userId,
      deviceId: device.id,
      action: "DEVICE_CONNECTED",
      details: {
        deviceName: device.deviceName,
        deviceType: device.deviceType,
        vendor: device.vendor,
        isSimulationMode: device.isSimulationMode,
      },
      ipAddress: ipAddress ?? null,
    },
  });

  return serializeDevice(device);
}

export async function updateDevice(
  caller: AuthenticatedContext,
  deviceId: string,
  input: UpdateDeviceInput,
  ipAddress?: string
) {
  const existing = await prisma.biometricDevice.findFirst({
    where: { id: deviceId, organizationId: caller.organizationId, deletedAt: null },
  });
  if (!existing) throw new AppError("Biometric device not found", 404);
  assertBranchPermission(caller, existing.branchId);

  const updated = await prisma.biometricDevice.update({
    where: { id: existing.id },
    data: {
      ...(input.deviceName !== undefined ? { deviceName: input.deviceName } : {}),
      ...(input.deviceType !== undefined ? { deviceType: input.deviceType } : {}),
      ...(input.vendor !== undefined ? { vendor: input.vendor } : {}),
      ...(input.apiEndpoint !== undefined ? { apiEndpoint: input.apiEndpoint } : {}),
      ...(input.apiSecret !== undefined ? { encryptedApiSecret: encryptSecret(input.apiSecret) } : {}),
      ...(input.connectionStatus !== undefined ? { connectionStatus: input.connectionStatus } : {}),
      ...(input.isSimulationMode !== undefined ? { isSimulationMode: input.isSimulationMode } : {}),
      ...(input.metadataJson !== undefined
        ? { metadataJson: input.metadataJson as Prisma.InputJsonValue }
        : {}),
      ...(input.connectionStatus === "ONLINE" ? { lastSyncAt: new Date() } : {}),
    },
    include: { branch: { select: { id: true, name: true, code: true } } },
  });

  if (input.connectionStatus !== undefined) {
    await prisma.biometricAuditLog.create({
      data: {
        organizationId: caller.organizationId,
        branchId: existing.branchId,
        actorUserId: caller.userId,
        deviceId: existing.id,
        action:
          input.connectionStatus === "ONLINE" ? "DEVICE_CONNECTED" : "DEVICE_DISCONNECTED",
        details: { connectionStatus: input.connectionStatus },
        ipAddress: ipAddress ?? null,
      },
    });
  }

  return serializeDevice(updated);
}

export async function deleteDevice(
  caller: AuthenticatedContext,
  deviceId: string,
  ipAddress?: string
) {
  const existing = await prisma.biometricDevice.findFirst({
    where: { id: deviceId, organizationId: caller.organizationId, deletedAt: null },
  });
  if (!existing) throw new AppError("Biometric device not found", 404);
  assertBranchPermission(caller, existing.branchId);

  await prisma.biometricDevice.update({
    where: { id: existing.id },
    data: { deletedAt: new Date(), connectionStatus: "DISCONNECTED" },
  });

  await prisma.biometricAuditLog.create({
    data: {
      organizationId: caller.organizationId,
      branchId: existing.branchId,
      actorUserId: caller.userId,
      deviceId: existing.id,
      action: "DEVICE_DISCONNECTED",
      details: { deleted: true },
      ipAddress: ipAddress ?? null,
    },
  });

  return { deleted: true };
}

export async function recordBiometricConsent(
  caller: AuthenticatedContext,
  memberId: string,
  input: ConsentInput,
  ipAddress?: string
) {
  const member = await assertAuthorizedMemberForBiometrics(caller, memberId);
  const now = new Date();
  const retentionUntil = new Date(now.getTime() + input.retentionDays * 86400000);
  const consentText = input.consentText ?? DEFAULT_CONSENT_TEXT;

  const updated = await prisma.$transaction(async (tx) => {
    const m = await tx.member.update({
      where: { id: member.id },
      data: {
        biometricConsentGiven: input.consentGiven,
        biometricConsentAt: input.consentGiven ? now : null,
        biometricConsentText: consentText,
        biometricRetentionUntil: input.consentGiven ? retentionUntil : null,
      },
    });

    await tx.userConsentRecord.create({
      data: {
        organizationId: caller.organizationId,
        memberId: member.id,
        consentType: ConsentType.PRIVACY_POLICY,
        version: "biometric-v1",
        granted: input.consentGiven,
        ipAddress: ipAddress ?? null,
        grantedAt: now,
        revokedAt: input.consentGiven ? null : now,
      },
    });

    await tx.biometricAuditLog.create({
      data: {
        organizationId: caller.organizationId,
        branchId: member.branchId,
        memberId: member.id,
        actorUserId: caller.userId,
        action: input.consentGiven ? "CONSENT_RECORDED" : "CONSENT_REVOKED",
        details: { consentText, retentionDays: input.retentionDays },
        ipAddress: ipAddress ?? null,
      },
    });

    return m;
  });

  return {
    memberId: updated.id,
    biometricConsentGiven: updated.biometricConsentGiven,
    biometricConsentAt: updated.biometricConsentAt,
    biometricRetentionUntil: updated.biometricRetentionUntil,
  };
}

export async function getMemberBiometricStatus(
  caller: AuthenticatedContext,
  memberId: string
) {
  const member = await assertAuthorizedMemberForBiometrics(caller, memberId);

  const [enrollments, auditLogs] = await Promise.all([
    prisma.biometricEnrollment.findMany({
      where: {
        organizationId: caller.organizationId,
        memberId: member.id,
        enrollmentStatus: { not: "DELETED" },
      },
      include: {
        device: {
          select: { id: true, deviceName: true, vendor: true, connectionStatus: true },
        },
      },
      orderBy: [{ enrolledAt: "desc" }],
    }),
    prisma.biometricAuditLog.findMany({
      where: { organizationId: caller.organizationId, memberId: member.id },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
  ]);

  const activeFingerprints = enrollments.filter(
    (e) => e.enrollmentType === "FINGERPRINT" && e.enrollmentStatus === "REGISTERED"
  );
  const activeFaces = enrollments.filter(
    (e) => e.enrollmentType === "FACE_RECOGNITION" && e.enrollmentStatus === "REGISTERED"
  );

  return {
    memberId: member.id,
    memberCode: member.memberCode,
    fullName: member.fullName,
    branchId: member.branchId,
    branchName: member.branch.name,
    photoRegistered: Boolean(member.avatarUrl),
    avatarUrl: member.avatarUrl,
    fingerprintRegistered: activeFingerprints.length > 0,
    fingerprintCount: activeFingerprints.length,
    faceRegistered: activeFaces.length > 0,
    consentGiven: member.biometricConsentGiven,
    consentAt: member.biometricConsentAt,
    retentionUntil: member.biometricRetentionUntil,
    enrollments: enrollments.map(serializeEnrollmentRedacted),
    auditLogs: auditLogs.map((l) => ({
      id: l.id,
      action: l.action,
      enrollmentType: l.enrollmentType,
      details: l.details,
      createdAt: l.createdAt,
    })),
  };
}

export async function enrollFingerprint(
  caller: AuthenticatedContext,
  input: EnrollFingerprintInput,
  ipAddress?: string
) {
  const member = await assertAuthorizedMemberForBiometrics(caller, input.memberId);
  const targetBranchId = input.branchId ?? member.branchId;
  if (targetBranchId !== member.branchId) {
    throw new AppError(
      "Branch isolation violation: fingerprint enrollment must match member home branch",
      403
    );
  }

  if (!member.biometricConsentGiven && !input.consentGiven) {
    throw new AppError(
      "Explicit member biometric consent is required before registering fingerprint data. Alternative QR/ID attendance is available.",
      400
    );
  }

  let resolvedDevice: {
    id: string;
    connectionStatus: BiometricConnectionStatus;
    isSimulationMode: boolean;
  } | null = null;
  if (input.deviceId) {
    const dev = await prisma.biometricDevice.findFirst({
      where: {
        id: input.deviceId,
        organizationId: caller.organizationId,
        branchId: member.branchId,
        deletedAt: null,
      },
      select: { id: true, connectionStatus: true, isSimulationMode: true },
    });
    if (!dev) {
      throw new AppError("Selected fingerprint scanner not found in this branch", 404);
    }
    if (dev.connectionStatus === "DISCONNECTED" || dev.connectionStatus === "OFFLINE") {
      throw new AppError("Fingerprint scanner is offline/disconnected", 503);
    }
    resolvedDevice = dev;
  }

  if (input.qualityScore < 50) {
    throw new AppError(
      `Fingerprint scan quality (${input.qualityScore}%) is below minimum 50%. Ask member to clean finger and try again.`,
      400
    );
  }

  const isSimulated = input.isSimulated || Boolean(resolvedDevice?.isSimulationMode);
  const templateHash = computeBiometricLookupHash(
    caller.organizationId,
    member.branchId,
    "FINGERPRINT",
    input.biometricReference,
    env.encryptionKey
  );
  const encryptedRef = encryptSecret(input.biometricReference);
  const encryptedTemplate = encryptSecret(
    JSON.stringify({
      modality: "FINGERPRINT",
      sdkProvider: input.sdkProvider,
      fingerIndex: input.fingerIndex,
      referenceHash: templateHash,
      rawImageStored: false,
    })
  );

  const created = await prisma.$transaction(async (tx) => {
    if (!member.biometricConsentGiven && input.consentGiven) {
      const now = new Date();
      await tx.member.update({
        where: { id: member.id },
        data: {
          biometricConsentGiven: true,
          biometricConsentAt: now,
          biometricConsentText: input.consentText ?? DEFAULT_CONSENT_TEXT,
          biometricRetentionUntil: new Date(now.getTime() + 730 * 86400000),
        },
      });
    }

    const prior = await tx.biometricEnrollment.findMany({
      where: {
        organizationId: caller.organizationId,
        memberId: member.id,
        enrollmentType: "FINGERPRINT",
        fingerIndex: input.fingerIndex,
        enrollmentStatus: "REGISTERED",
      },
      select: { id: true },
    });

    if (prior.length > 0) {
      await tx.biometricEnrollment.updateMany({
        where: { id: { in: prior.map((p) => p.id) } },
        data: { enrollmentStatus: "REVOKED", revokedAt: new Date() },
      });
    }

    const enrollment = await tx.biometricEnrollment.create({
      data: {
        organizationId: caller.organizationId,
        branchId: member.branchId,
        memberId: member.id,
        enrollmentType: "FINGERPRINT",
        deviceId: resolvedDevice?.id ?? null,
        fingerIndex: input.fingerIndex,
        fingerLabel: input.fingerLabel,
        biometricReference: encryptedRef,
        encryptedTemplate,
        templateHash,
        sdkProvider: input.sdkProvider,
        qualityScore: input.qualityScore,
        livenessVerified: true,
        enrollmentStatus: "REGISTERED",
        isSimulated,
        enrolledByUserId: caller.userId,
      },
      include: {
        device: {
          select: { id: true, deviceName: true, vendor: true, connectionStatus: true },
        },
      },
    });

    await tx.biometricAuditLog.create({
      data: {
        organizationId: caller.organizationId,
        branchId: member.branchId,
        memberId: member.id,
        actorUserId: caller.userId,
        deviceId: resolvedDevice?.id ?? null,
        action: prior.length > 0 ? "RE_ENROLLED" : "ENROLLED",
        enrollmentType: "FINGERPRINT",
        details: {
          fingerIndex: input.fingerIndex,
          fingerLabel: input.fingerLabel,
          sdkProvider: input.sdkProvider,
          qualityScore: input.qualityScore,
          isSimulated,
        },
        ipAddress: ipAddress ?? null,
      },
    });

    return enrollment;
  });

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "BIOMETRIC_FINGERPRINT_ENROLLED",
    targetType: "Member",
    targetId: member.id,
    metadata: { fingerIndex: input.fingerIndex, isSimulated },
    ipAddress,
  });

  return serializeEnrollmentRedacted(created);
}

export async function enrollFace(
  caller: AuthenticatedContext,
  input: EnrollFaceInput,
  ipAddress?: string
) {
  const member = await assertAuthorizedMemberForBiometrics(caller, input.memberId);
  const targetBranchId = input.branchId ?? member.branchId;
  if (targetBranchId !== member.branchId) {
    throw new AppError(
      "Branch isolation violation: face enrollment must match member home branch",
      403
    );
  }

  if (!member.biometricConsentGiven && !input.consentGiven) {
    throw new AppError(
      "Explicit member biometric consent is required before registering face recognition data. Alternative QR/ID attendance is available.",
      400
    );
  }

  const qualityCheck = validateFaceQualityAndLiveness({
    qualityScore: input.qualityScore,
    livenessScore: input.livenessScore,
    livenessVerified: input.livenessVerified,
    lightingOk: input.lightingOk,
    faceCentered: input.faceCentered,
  });
  if (!qualityCheck.ok) {
    throw new AppError(qualityCheck.reason!, 400);
  }

  let resolvedDevice: {
    id: string;
    connectionStatus: BiometricConnectionStatus;
    isSimulationMode: boolean;
  } | null = null;
  if (input.deviceId) {
    const dev = await prisma.biometricDevice.findFirst({
      where: {
        id: input.deviceId,
        organizationId: caller.organizationId,
        branchId: member.branchId,
        deletedAt: null,
      },
      select: { id: true, connectionStatus: true, isSimulationMode: true },
    });
    if (!dev) {
      throw new AppError("Selected face recognition camera not found in this branch", 404);
    }
    if (dev.connectionStatus === "DISCONNECTED" || dev.connectionStatus === "OFFLINE") {
      throw new AppError("Face recognition camera is offline/disconnected", 503);
    }
    resolvedDevice = dev;
  }

  const normalizedVector = normalizeDescriptorVector(input.descriptor);
  const isSimulated = input.isSimulated || Boolean(resolvedDevice?.isSimulationMode);
  const rawFaceRef = `FACE-${member.id}-${Date.now()}`;
  const templateHash = computeBiometricLookupHash(
    caller.organizationId,
    member.branchId,
    "FACE_RECOGNITION",
    JSON.stringify(normalizedVector.slice(0, 16)),
    env.encryptionKey
  );
  const encryptedRef = encryptSecret(rawFaceRef);
  const encryptedTemplate = encryptSecret(
    JSON.stringify({
      modality: "FACE_RECOGNITION",
      sdkProvider: input.sdkProvider,
      dimensions: normalizedVector.length,
      vector: normalizedVector,
    })
  );

  const created = await prisma.$transaction(async (tx) => {
    if (!member.biometricConsentGiven && input.consentGiven) {
      const now = new Date();
      await tx.member.update({
        where: { id: member.id },
        data: {
          biometricConsentGiven: true,
          biometricConsentAt: now,
          biometricConsentText: input.consentText ?? DEFAULT_CONSENT_TEXT,
          biometricRetentionUntil: new Date(now.getTime() + 730 * 86400000),
        },
      });
    }

    const prior = await tx.biometricEnrollment.findMany({
      where: {
        organizationId: caller.organizationId,
        memberId: member.id,
        enrollmentType: "FACE_RECOGNITION",
        enrollmentStatus: "REGISTERED",
      },
      select: { id: true },
    });

    if (prior.length > 0) {
      await tx.biometricEnrollment.updateMany({
        where: { id: { in: prior.map((p) => p.id) } },
        data: { enrollmentStatus: "REVOKED", revokedAt: new Date() },
      });
    }

    const enrollment = await tx.biometricEnrollment.create({
      data: {
        organizationId: caller.organizationId,
        branchId: member.branchId,
        memberId: member.id,
        enrollmentType: "FACE_RECOGNITION",
        deviceId: resolvedDevice?.id ?? null,
        biometricReference: encryptedRef,
        encryptedTemplate,
        templateHash,
        sdkProvider: input.sdkProvider,
        qualityScore: input.qualityScore,
        livenessVerified: true,
        enrollmentStatus: "REGISTERED",
        isSimulated,
        enrolledByUserId: caller.userId,
      },
      include: {
        device: {
          select: { id: true, deviceName: true, vendor: true, connectionStatus: true },
        },
      },
    });

    await tx.biometricAuditLog.create({
      data: {
        organizationId: caller.organizationId,
        branchId: member.branchId,
        memberId: member.id,
        actorUserId: caller.userId,
        deviceId: resolvedDevice?.id ?? null,
        action: prior.length > 0 ? "RE_ENROLLED" : "ENROLLED",
        enrollmentType: "FACE_RECOGNITION",
        details: {
          sdkProvider: input.sdkProvider,
          qualityScore: input.qualityScore,
          livenessScore: input.livenessScore,
          dimensions: normalizedVector.length,
          isSimulated,
        },
        ipAddress: ipAddress ?? null,
      },
    });

    return enrollment;
  });

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "BIOMETRIC_FACE_ENROLLED",
    targetType: "Member",
    targetId: member.id,
    metadata: { qualityScore: input.qualityScore, isSimulated },
    ipAddress,
  });

  return serializeEnrollmentRedacted(created);
}

export async function deleteMemberBiometric(
  caller: AuthenticatedContext,
  memberId: string,
  input: DeleteBiometricInput,
  ipAddress?: string
) {
  const member = await assertAuthorizedMemberForBiometrics(caller, memberId);

  const targets = await prisma.biometricEnrollment.findMany({
    where: {
      organizationId: caller.organizationId,
      memberId: member.id,
      enrollmentStatus: { not: "DELETED" },
      ...(input.enrollmentId ? { id: input.enrollmentId } : {}),
      ...(input.enrollmentType ? { enrollmentType: input.enrollmentType } : {}),
    },
    select: { id: true, enrollmentType: true },
  });

  if (targets.length === 0) {
    throw new AppError("No active biometric registrations found to remove", 404);
  }

  await prisma.$transaction(async (tx) => {
    await tx.biometricEnrollment.updateMany({
      where: { id: { in: targets.map((t) => t.id) } },
      data: {
        enrollmentStatus: "DELETED",
        revokedAt: new Date(),
        encryptedTemplate: "DELETED_TEMPLATE",
        biometricReference: "DELETED_REF",
        templateHash: `DELETED_${crypto.randomUUID()}`,
      },
    });

    await tx.biometricAuditLog.create({
      data: {
        organizationId: caller.organizationId,
        branchId: member.branchId,
        memberId: member.id,
        actorUserId: caller.userId,
        action: "DELETED",
        enrollmentType: input.enrollmentType ?? null,
        details: {
          removedCount: targets.length,
          reason: input.reason,
        },
        ipAddress: ipAddress ?? null,
      },
    });
  });

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "BIOMETRIC_DELETED",
    targetType: "Member",
    targetId: member.id,
    metadata: { removedCount: targets.length, enrollmentType: input.enrollmentType ?? "ALL" },
    ipAddress,
  });

  return { removedCount: targets.length };
}

async function validateDeviceForScan(params: {
  organizationId: string;
  branchId: string;
  deviceId?: string | null;
}) {
  if (!params.deviceId) return null;
  const device = await prisma.biometricDevice.findFirst({
    where: {
      id: params.deviceId,
      organizationId: params.organizationId,
      deletedAt: null,
    },
    select: {
      id: true,
      branchId: true,
      deviceName: true,
      connectionStatus: true,
      isSimulationMode: true,
    },
  });
  if (!device) {
    throw new AppError("Biometric device not found in your organization", 404);
  }
  if (device.branchId !== params.branchId) {
    throw new AppError(
      "Branch isolation violation: device belongs to a different gym branch",
      403
    );
  }
  if (device.connectionStatus === "DISCONNECTED" || device.connectionStatus === "OFFLINE") {
    throw new AppError(
      `Biometric device '${device.deviceName}' is currently ${device.connectionStatus.toLowerCase()}`,
      503
    );
  }
  return device;
}

async function validateSimulatedCheckInEligibility(params: {
  organizationId: string;
  memberId: string;
  branchId: string;
  overrideUsed: boolean;
}) {
  const member = await prisma.member.findFirst({
    where: { id: params.memberId, organizationId: params.organizationId, deletedAt: null },
    include: {
      branch: { select: { id: true, name: true } },
      memberships: { orderBy: [{ createdAt: "desc" }], include: { membershipPlan: true } },
    },
  });
  if (!member) {
    return { ok: false as const, status: BiometricEventStatus.UNKNOWN_MEMBER, reason: "Member Not Recognized. Please try again or contact the gym administrator." };
  }
  if (member.status === "INACTIVE" || member.status === "SUSPENDED" || member.status === "ARCHIVED") {
    return { ok: false as const, status: BiometricEventStatus.REJECTED, reason: `Member account (${member.memberCode}) is ${member.status}` };
  }
  const activeMs = member.memberships[0];
  if (!activeMs) {
    return { ok: false as const, status: BiometricEventStatus.REJECTED, reason: "Member does not have an active membership" };
  }
  if (activeMs.status === "EXPIRED" || (activeMs.endDate < new Date() && !params.overrideUsed)) {
    return { ok: false as const, status: BiometricEventStatus.REJECTED, reason: `Membership expired on ${activeMs.endDate.toISOString().slice(0, 10)}` };
  }
  if (activeMs.status === "FROZEN" && !params.overrideUsed) {
    return { ok: false as const, status: BiometricEventStatus.REJECTED, reason: "Membership is currently FROZEN" };
  }
  const existingRealOrSim = await prisma.attendance.findFirst({
    where: { organizationId: params.organizationId, memberId: member.id, status: "CHECKED_IN" },
    select: { id: true },
  });
  if (existingRealOrSim) {
    return { ok: false as const, status: BiometricEventStatus.DUPLICATE, reason: "Member is already checked in and must check out before checking in again" };
  }
  return {
    ok: true as const,
    member,
    activeMs,
  };
}

async function finalizeRecognizedCheckIn(params: {
  caller: AuthenticatedContext;
  memberId: string;
  branchId: string;
  device: { id: string; deviceName: string; isSimulationMode: boolean } | null;
  eventType: BiometricType;
  attendanceMethod: AttendanceMethod;
  methodDisplay: "Fingerprint" | "Face Recognition";
  eventIdentifier: string;
  confidenceScore: number;
  livenessScore: number;
  livenessPassed: boolean;
  isSimulated: boolean;
  overrideUsed: boolean;
  attendanceTimestamp: Date;
  ipAddress?: string;
}) {
  const existingEvent = await prisma.biometricEvent.findUnique({
    where: {
      organizationId_eventIdentifier: {
        organizationId: params.caller.organizationId,
        eventIdentifier: params.eventIdentifier,
      },
    },
  });
  if (existingEvent) {
    return {
      recognized: existingEvent.processingStatus === "PROCESSED",
      duplicateEvent: true,
      isSimulated: existingEvent.isSimulated,
      processingStatus: existingEvent.processingStatus,
      message:
        existingEvent.processingStatus === "PROCESSED"
          ? "ATTENDANCE MARKED SUCCESSFULLY!"
          : existingEvent.rejectionReason ?? "Member Not Recognized. Please try again or contact the gym administrator.",
    };
  }

  const branch = await prisma.branch.findFirst({
    where: { id: params.branchId, organizationId: params.caller.organizationId, deletedAt: null },
    select: { id: true, name: true },
  });
  if (!branch) throw new AppError("Branch not found", 404);

  if (params.isSimulated) {
    // Module 9: Never treat simulated biometric events as real attendance
    const eligibility = await validateSimulatedCheckInEligibility({
      organizationId: params.caller.organizationId,
      memberId: params.memberId,
      branchId: params.branchId,
      overrideUsed: params.overrideUsed,
    });

    const event = await prisma.biometricEvent.create({
      data: {
        organizationId: params.caller.organizationId,
        branchId: params.branchId,
        memberId: params.memberId,
        deviceId: params.device?.id ?? null,
        eventType: params.eventType,
        eventIdentifier: params.eventIdentifier,
        confidenceScore: params.confidenceScore,
        livenessScore: params.livenessScore,
        livenessPassed: params.livenessPassed,
        isSimulated: true,
        processingStatus: eligibility.ok ? BiometricEventStatus.PROCESSED : eligibility.status,
        rejectionReason: eligibility.ok ? null : eligibility.reason,
        attendanceTimestamp: params.attendanceTimestamp,
      },
    });

    await prisma.biometricAuditLog.create({
      data: {
        organizationId: params.caller.organizationId,
        branchId: params.branchId,
        memberId: params.memberId,
        actorUserId: params.caller.userId,
        deviceId: params.device?.id ?? null,
        action: eligibility.ok ? "SIMULATED_CHECK_IN_GRANTED" : "SIMULATED_CHECK_IN_REJECTED",
        enrollmentType: params.eventType,
        details: {
          isSimulated: true,
          confidenceScore: params.confidenceScore,
          reason: eligibility.ok ? null : eligibility.reason,
        },
        ipAddress: params.ipAddress ?? null,
      },
    });

    if (!eligibility.ok) {
      return {
        recognized: true,
        attendanceRecorded: false,
        isSimulated: true,
        processingStatus: eligibility.status,
        message: eligibility.reason,
        eventId: event.id,
      };
    }

    return {
      recognized: true,
      attendanceRecorded: false,
      isSimulated: true,
      processingStatus: "PROCESSED",
      message: "SIMULATED ATTENDANCE CHECK PASSED (Not recorded in live attendance ledger)",
      confirmation: {
        title: "ATTENDANCE MARKED SUCCESSFULLY!",
        memberId: eligibility.member.id,
        memberCode: eligibility.member.memberCode,
        memberName: eligibility.member.fullName,
        memberPhoto: eligibility.member.avatarUrl,
        branchName: branch.name,
        attendanceMethod: params.methodDisplay,
        checkInTime: params.attendanceTimestamp.toISOString(),
        membershipStatus: eligibility.activeMs.status,
        confidenceScore: params.confidenceScore,
        isSimulated: true,
      },
      eventId: event.id,
    };
  }

  // Real biometric check-in -> invokes production attendance validation & creates Attendance row
  try {
    const attendance = await checkInMember(
      params.caller,
      {
        memberId: params.memberId,
        branchId: params.branchId,
        method: params.attendanceMethod,
        deviceLabel: params.device?.deviceName ?? params.methodDisplay,
        overrideUsed: params.overrideUsed,
        checkInTime: params.attendanceTimestamp.toISOString(),
      },
      params.ipAddress
    );

    const memberDetails = await prisma.member.findUnique({
      where: { id: params.memberId },
      select: {
        id: true,
        memberCode: true,
        fullName: true,
        avatarUrl: true,
        memberships: {
          orderBy: [{ createdAt: "desc" }],
          take: 1,
          select: { status: true },
        },
      },
    });

    const event = await prisma.biometricEvent.create({
      data: {
        organizationId: params.caller.organizationId,
        branchId: params.branchId,
        memberId: params.memberId,
        deviceId: params.device?.id ?? null,
        attendanceId: attendance.id,
        eventType: params.eventType,
        eventIdentifier: params.eventIdentifier,
        confidenceScore: params.confidenceScore,
        livenessScore: params.livenessScore,
        livenessPassed: params.livenessPassed,
        isSimulated: false,
        processingStatus: BiometricEventStatus.PROCESSED,
        attendanceTimestamp: attendance.checkInTime,
      },
    });

    await prisma.biometricAuditLog.create({
      data: {
        organizationId: params.caller.organizationId,
        branchId: params.branchId,
        memberId: params.memberId,
        actorUserId: params.caller.userId,
        deviceId: params.device?.id ?? null,
        action: "CHECK_IN_GRANTED",
        enrollmentType: params.eventType,
        details: {
          attendanceId: attendance.id,
          confidenceScore: params.confidenceScore,
        },
        ipAddress: params.ipAddress ?? null,
      },
    });

    return {
      recognized: true,
      attendanceRecorded: true,
      isSimulated: false,
      processingStatus: "PROCESSED",
      message: "ATTENDANCE MARKED SUCCESSFULLY!",
      confirmation: {
        title: "ATTENDANCE MARKED SUCCESSFULLY!",
        memberId: memberDetails?.id ?? params.memberId,
        memberCode: memberDetails?.memberCode ?? "",
        memberName: memberDetails?.fullName ?? "Member",
        memberPhoto: memberDetails?.avatarUrl ?? null,
        branchName: branch.name,
        attendanceMethod: params.methodDisplay,
        checkInTime: attendance.checkInTime.toISOString(),
        membershipStatus: memberDetails?.memberships[0]?.status ?? "ACTIVE",
        confidenceScore: params.confidenceScore,
        isSimulated: false,
      },
      attendanceId: attendance.id,
      eventId: event.id,
    };
  } catch (err) {
    const reason = err instanceof AppError ? err.message : "Attendance validation rejected";
    const isDuplicate =
      reason.toLowerCase().includes("already checked in") ||
      reason.toLowerCase().includes("daily check-in limit");
    const processingStatus = isDuplicate
      ? BiometricEventStatus.DUPLICATE
      : BiometricEventStatus.REJECTED;

    await prisma.biometricEvent.create({
      data: {
        organizationId: params.caller.organizationId,
        branchId: params.branchId,
        memberId: params.memberId,
        deviceId: params.device?.id ?? null,
        eventType: params.eventType,
        eventIdentifier: params.eventIdentifier,
        confidenceScore: params.confidenceScore,
        livenessScore: params.livenessScore,
        livenessPassed: params.livenessPassed,
        isSimulated: false,
        processingStatus,
        rejectionReason: reason,
        attendanceTimestamp: params.attendanceTimestamp,
      },
    });

    await prisma.biometricAuditLog.create({
      data: {
        organizationId: callerIdFallback(params.caller),
        branchId: params.branchId,
        memberId: params.memberId,
        actorUserId: params.caller.userId,
        deviceId: params.device?.id ?? null,
        action: "CHECK_IN_REJECTED",
        enrollmentType: params.eventType,
        details: { processingStatus, reason },
        ipAddress: params.ipAddress ?? null,
      },
    });

    return {
      recognized: true,
      attendanceRecorded: false,
      isSimulated: false,
      processingStatus,
      message: reason,
    };
  }
}

function callerIdFallback(caller: AuthenticatedContext) {
  return caller.organizationId;
}

export async function processFingerprintAttendance(
  caller: AuthenticatedContext,
  input: FingerprintScanInput,
  ipAddress?: string
) {
  assertBranchPermission(caller, input.branchId);
  const device = await validateDeviceForScan({
    organizationId: caller.organizationId,
    branchId: input.branchId,
    deviceId: input.deviceId,
  });

  const isSimulated = input.isSimulated || Boolean(device?.isSimulationMode);
  const eventIdentifier = input.eventIdentifier ?? `FP-${Date.now()}-${crypto.randomUUID()}`;
  const templateHash = computeBiometricLookupHash(
    caller.organizationId,
    input.branchId,
    "FINGERPRINT",
    input.biometricReference,
    env.encryptionKey
  );

  // Strict multi-branch & multi-tenant match
  const match = await prisma.biometricEnrollment.findFirst({
    where: {
      organizationId: caller.organizationId,
      branchId: input.branchId,
      enrollmentType: "FINGERPRINT",
      enrollmentStatus: "REGISTERED",
      templateHash,
    },
    select: { id: true, memberId: true },
  });

  if (!match) {
    await prisma.biometricEvent.create({
      data: {
        organizationId: caller.organizationId,
        branchId: input.branchId,
        deviceId: device?.id ?? null,
        eventType: "FINGERPRINT",
        eventIdentifier,
        confidenceScore: 0,
        livenessPassed: true,
        isSimulated,
        processingStatus: BiometricEventStatus.UNKNOWN_MEMBER,
        rejectionReason: "Member Not Recognized. Please try again or contact the gym administrator.",
        attendanceTimestamp: input.attendanceTimestamp
          ? new Date(input.attendanceTimestamp)
          : new Date(),
      },
    });
    return {
      recognized: false,
      attendanceRecorded: false,
      isSimulated,
      processingStatus: "UNKNOWN_MEMBER",
      message: "Member Not Recognized. Please try again or contact the gym administrator.",
    };
  }

  return finalizeRecognizedCheckIn({
    caller,
    memberId: match.memberId,
    branchId: input.branchId,
    device,
    eventType: "FINGERPRINT",
    attendanceMethod: AttendanceMethod.FINGERPRINT,
    methodDisplay: "Fingerprint",
    eventIdentifier,
    confidenceScore: input.confidenceScore,
    livenessScore: 1,
    livenessPassed: true,
    isSimulated,
    overrideUsed: input.overrideUsed,
    attendanceTimestamp: input.attendanceTimestamp
      ? new Date(input.attendanceTimestamp)
      : new Date(),
    ipAddress,
  });
}

export async function processFaceAttendance(
  caller: AuthenticatedContext,
  input: FaceIdentifyInput,
  ipAddress?: string
) {
  assertBranchPermission(caller, input.branchId);
  const device = await validateDeviceForScan({
    organizationId: caller.organizationId,
    branchId: input.branchId,
    deviceId: input.deviceId,
  });

  const isSimulated = input.isSimulated || Boolean(device?.isSimulationMode);
  const eventIdentifier = input.eventIdentifier ?? `FACE-${Date.now()}-${crypto.randomUUID()}`;
  const ts = input.attendanceTimestamp ? new Date(input.attendanceTimestamp) : new Date();

  const qualityCheck = validateFaceQualityAndLiveness({
    qualityScore: input.qualityScore,
    livenessScore: input.livenessScore,
    livenessVerified: input.livenessVerified,
    lightingOk: input.lightingOk,
    faceCentered: input.faceCentered,
  });
  if (!qualityCheck.ok) {
    await prisma.biometricEvent.create({
      data: {
        organizationId: caller.organizationId,
        branchId: input.branchId,
        deviceId: device?.id ?? null,
        eventType: "FACE_RECOGNITION",
        eventIdentifier,
        confidenceScore: 0,
        livenessScore: input.livenessScore,
        livenessPassed: false,
        isSimulated,
        processingStatus: BiometricEventStatus.REJECTED,
        rejectionReason: qualityCheck.reason!,
        attendanceTimestamp: ts,
      },
    });
    return {
      recognized: false,
      attendanceRecorded: false,
      isSimulated,
      processingStatus: "REJECTED",
      message: qualityCheck.reason!,
    };
  }

  const probeVector = normalizeDescriptorVector(input.descriptor);

  // Strict multi-branch isolation: only search face templates enrolled in THIS org & branch
  const enrolledFaces = await prisma.biometricEnrollment.findMany({
    where: {
      organizationId: caller.organizationId,
      branchId: input.branchId,
      enrollmentType: "FACE_RECOGNITION",
      enrollmentStatus: "REGISTERED",
    },
    select: {
      id: true,
      memberId: true,
      encryptedTemplate: true,
    },
  });

  let bestMemberId: string | null = null;
  let bestScore = -1;

  for (const row of enrolledFaces) {
    try {
      const parsed = JSON.parse(decryptSecret(row.encryptedTemplate)) as { vector?: number[] };
      if (!Array.isArray(parsed.vector) || parsed.vector.length !== probeVector.length) continue;
      const sim = computeCosineSimilarity(probeVector, parsed.vector);
      if (sim > bestScore) {
        bestScore = sim;
        bestMemberId = row.memberId;
      }
    } catch {
      // ignore corrupted/deleted template
    }
  }

  if (!bestMemberId || bestScore < input.confidenceThreshold) {
    await prisma.biometricEvent.create({
      data: {
        organizationId: caller.organizationId,
        branchId: input.branchId,
        deviceId: device?.id ?? null,
        eventType: "FACE_RECOGNITION",
        eventIdentifier,
        confidenceScore: Math.max(0, Math.round(bestScore * 10000) / 100),
        livenessScore: input.livenessScore,
        livenessPassed: true,
        isSimulated,
        processingStatus: BiometricEventStatus.UNKNOWN_MEMBER,
        rejectionReason: "Member Not Recognized. Please try again or contact the gym administrator.",
        attendanceTimestamp: ts,
      },
    });
    return {
      recognized: false,
      attendanceRecorded: false,
      isSimulated,
      processingStatus: "UNKNOWN_MEMBER",
      message: "Member Not Recognized. Please try again or contact the gym administrator.",
    };
  }

  return finalizeRecognizedCheckIn({
    caller,
    memberId: bestMemberId,
    branchId: input.branchId,
    device,
    eventType: "FACE_RECOGNITION",
    attendanceMethod: AttendanceMethod.FACE_RECOGNITION,
    methodDisplay: "Face Recognition",
    eventIdentifier,
    confidenceScore: Math.round(bestScore * 10000) / 100,
    livenessScore: input.livenessScore,
    livenessPassed: true,
    isSimulated,
    overrideUsed: input.overrideUsed,
    attendanceTimestamp: ts,
    ipAddress,
  });
}

export async function ingestSignedDeviceWebhook(params: {
  rawBody?: Buffer;
  signatureHeader?: string;
  input: DeviceWebhookInput;
  ipAddress?: string;
}) {
  const device = await prisma.biometricDevice.findFirst({
    where: {
      branchId: params.input.branchId,
      deviceIdentifier: params.input.deviceIdentifier,
      deletedAt: null,
    },
  });
  if (!device) {
    throw new AppError("Registered biometric device not found for this branch", 404);
  }
  if (!device.encryptedApiSecret) {
    throw new AppError("Device webhook secret is not configured", 401);
  }

  const secret = decryptSecret(device.encryptedApiSecret);
  if (!verifyMetaWebhookSignature(params.rawBody, params.signatureHeader, secret)) {
    throw new AppError("Invalid biometric device signature", 401);
  }

  if (device.connectionStatus === "DISCONNECTED" || device.connectionStatus === "OFFLINE") {
    throw new AppError(`Biometric device '${device.deviceName}' is ${device.connectionStatus}`, 503);
  }

  await prisma.biometricDevice.update({
    where: { id: device.id },
    data: { lastSyncAt: new Date() },
  });

  const systemCaller: AuthenticatedContext = {
    userId: "00000000-0000-0000-0000-000000000000",
    fullName: device.deviceName,
    email: "biometric-device@vyqora.system",
    organizationId: device.organizationId,
    allBranchesAccess: true,
    branchIds: [device.branchId],
    roles: [SYSTEM_ROLE_SLUGS.GYM_OWNER],
    permissions: ["attendance.checkin"],
  };

  if (params.input.eventType === "FINGERPRINT") {
    return processFingerprintAttendance(
      systemCaller,
      {
        branchId: device.branchId,
        deviceId: device.id,
        biometricReference: params.input.biometricReference,
        eventIdentifier: params.input.eventIdentifier,
        confidenceScore: params.input.confidenceScore ?? 98,
        isSimulated: params.input.isSimulated || device.isSimulationMode,
        overrideUsed: false,
        attendanceTimestamp: params.input.attendanceTimestamp,
      },
      params.ipAddress
    );
  }

  const templateHash = computeBiometricLookupHash(
    device.organizationId,
    device.branchId,
    "FACE_RECOGNITION",
    params.input.biometricReference,
    env.encryptionKey
  );
  const faceMatch = await prisma.biometricEnrollment.findFirst({
    where: {
      organizationId: device.organizationId,
      branchId: device.branchId,
      enrollmentType: "FACE_RECOGNITION",
      enrollmentStatus: "REGISTERED",
      templateHash,
    },
    select: { memberId: true },
  });

  if (!faceMatch) {
    return {
      recognized: false,
      attendanceRecorded: false,
      processingStatus: "UNKNOWN_MEMBER",
      message: "Member Not Recognized. Please try again or contact the gym administrator.",
    };
  }

  return finalizeRecognizedCheckIn({
    caller: systemCaller,
    memberId: faceMatch.memberId,
    branchId: device.branchId,
    device,
    eventType: "FACE_RECOGNITION",
    attendanceMethod: AttendanceMethod.FACE_RECOGNITION,
    methodDisplay: "Face Recognition",
    eventIdentifier: params.input.eventIdentifier,
    confidenceScore: params.input.confidenceScore ?? 95,
    livenessScore: params.input.livenessPassed ? 0.95 : 0.2,
    livenessPassed: params.input.livenessPassed,
    isSimulated: params.input.isSimulated || device.isSimulationMode,
    overrideUsed: false,
    attendanceTimestamp: params.input.attendanceTimestamp
      ? new Date(params.input.attendanceTimestamp)
      : new Date(),
    ipAddress: params.ipAddress,
  });
}

export async function syncOfflineBatchEvents(
  caller: AuthenticatedContext,
  input: OfflineBatchInput,
  ipAddress?: string
) {
  const device = await prisma.biometricDevice.findFirst({
    where: { id: input.deviceId, organizationId: caller.organizationId, deletedAt: null },
  });
  if (!device) throw new AppError("Biometric device not found", 404);
  assertBranchPermission(caller, device.branchId);

  const results = [];
  for (const ev of input.events) {
    if (ev.eventType === "FINGERPRINT") {
      const r = await processFingerprintAttendance(
        caller,
        {
          branchId: device.branchId,
          deviceId: device.id,
          biometricReference: ev.biometricReference,
          eventIdentifier: ev.eventIdentifier,
          confidenceScore: ev.confidenceScore ?? 95,
          isSimulated: device.isSimulationMode,
          overrideUsed: false,
          attendanceTimestamp: ev.attendanceTimestamp,
        },
        ipAddress
      );
      results.push({ eventIdentifier: ev.eventIdentifier, ...r });
    }
  }

  await prisma.biometricDevice.update({
    where: { id: device.id },
    data: { lastSyncAt: new Date() },
  });

  return { syncedCount: results.length, results };
}

export async function listBiometricEvents(
  caller: AuthenticatedContext,
  query: ListEventsQuery
) {
  if (query.branchId) {
    assertBranchPermission(caller, query.branchId);
  }

  const events = await prisma.biometricEvent.findMany({
    where: {
      organizationId: caller.organizationId,
      ...(query.branchId
        ? { branchId: query.branchId }
        : caller.allBranchesAccess
          ? {}
          : { branchId: { in: caller.branchIds } }),
      ...(query.memberId ? { memberId: query.memberId } : {}),
      ...(query.eventType ? { eventType: query.eventType } : {}),
      ...(query.processingStatus ? { processingStatus: query.processingStatus } : {}),
      ...(!query.includeSimulated ? { isSimulated: false } : {}),
    },
    include: {
      member: { select: { id: true, memberCode: true, fullName: true, avatarUrl: true } },
      branch: { select: { id: true, name: true, code: true } },
      device: { select: { id: true, deviceName: true, vendor: true } },
    },
    orderBy: { createdAt: "desc" },
    take: query.limit,
  });

  return events;
}
