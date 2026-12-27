import {
  BiometricConnectionStatus,
  BiometricDeviceType,
  BiometricEventStatus,
  BiometricType,
} from "@prisma/client";
import { z } from "zod";

export const createBiometricDeviceSchema = z.object({
  branchId: z.string().uuid(),
  deviceName: z.string().trim().min(2).max(100),
  deviceType: z.nativeEnum(BiometricDeviceType),
  vendor: z
    .enum(["SIMULATION", "ZKTECO_ESSL", "MANTRA_USB", "SUPREMA_BIOSTAR", "EDGE_FACE_CAMERA"])
    .default("ZKTECO_ESSL"),
  deviceIdentifier: z.string().trim().min(2).max(120),
  apiEndpoint: z.string().trim().url().max(300).nullable().optional(),
  apiSecret: z.string().trim().min(8).max(256).optional(),
  connectionStatus: z.nativeEnum(BiometricConnectionStatus).default("ONLINE"),
  isSimulationMode: z.boolean().default(false),
  metadataJson: z.record(z.unknown()).optional(),
});

export const updateBiometricDeviceSchema = z.object({
  deviceName: z.string().trim().min(2).max(100).optional(),
  deviceType: z.nativeEnum(BiometricDeviceType).optional(),
  vendor: z
    .enum(["SIMULATION", "ZKTECO_ESSL", "MANTRA_USB", "SUPREMA_BIOSTAR", "EDGE_FACE_CAMERA"])
    .optional(),
  apiEndpoint: z.string().trim().url().max(300).nullable().optional(),
  apiSecret: z.string().trim().min(8).max(256).optional(),
  connectionStatus: z.nativeEnum(BiometricConnectionStatus).optional(),
  isSimulationMode: z.boolean().optional(),
  metadataJson: z.record(z.unknown()).optional(),
});

export const listBiometricDevicesQuerySchema = z.object({
  branchId: z.string().uuid().optional(),
  deviceType: z.nativeEnum(BiometricDeviceType).optional(),
});

export const recordBiometricConsentSchema = z.object({
  consentGiven: z.boolean(),
  consentText: z.string().trim().min(10).max(2000).optional(),
  retentionDays: z.coerce.number().int().min(30).max(3650).default(730),
});

export const enrollFingerprintSchema = z.object({
  memberId: z.string().uuid(),
  branchId: z.string().uuid().optional(),
  deviceId: z.string().uuid().nullable().optional(),
  fingerIndex: z.coerce.number().int().min(1).max(10).default(2),
  fingerLabel: z.string().trim().min(2).max(60).default("Right Index"),
  biometricReference: z.string().trim().min(6).max(256),
  sdkProvider: z.string().trim().min(2).max(80).default("ZKTECO_ESSL"),
  qualityScore: z.coerce.number().min(0).max(100).default(92),
  consentGiven: z.boolean().default(false),
  consentText: z.string().trim().max(2000).optional(),
  isSimulated: z.boolean().default(false),
});

export const enrollFaceSchema = z.object({
  memberId: z.string().uuid(),
  branchId: z.string().uuid().optional(),
  deviceId: z.string().uuid().nullable().optional(),
  descriptor: z
    .array(z.number().finite())
    .min(32, "Protected face descriptor must contain at least 32 dimensions")
    .max(512),
  sdkProvider: z.string().trim().min(2).max(80).default("EDGE_FACE_CAMERA"),
  qualityScore: z.coerce.number().min(0).max(1),
  livenessScore: z.coerce.number().min(0).max(1),
  livenessVerified: z.boolean(),
  lightingOk: z.boolean().optional(),
  faceCentered: z.boolean().optional(),
  consentGiven: z.boolean().default(false),
  consentText: z.string().trim().max(2000).optional(),
  isSimulated: z.boolean().default(false),
});

export const deleteBiometricSchema = z.object({
  enrollmentType: z.nativeEnum(BiometricType).optional(),
  enrollmentId: z.string().uuid().optional(),
  reason: z.string().trim().min(2).max(300).default("Removed by gym administrator"),
});

export const fingerprintScanCheckInSchema = z.object({
  branchId: z.string().uuid(),
  deviceId: z.string().uuid().nullable().optional(),
  biometricReference: z.string().trim().min(6).max(256),
  eventIdentifier: z.string().trim().min(4).max(160).optional(),
  confidenceScore: z.coerce.number().min(0).max(100).default(98),
  isSimulated: z.boolean().default(false),
  overrideUsed: z.boolean().default(false),
  attendanceTimestamp: z.string().datetime().optional(),
});

export const faceIdentifyCheckInSchema = z.object({
  branchId: z.string().uuid(),
  deviceId: z.string().uuid().nullable().optional(),
  descriptor: z.array(z.number().finite()).min(32).max(512),
  qualityScore: z.coerce.number().min(0).max(1),
  livenessScore: z.coerce.number().min(0).max(1),
  livenessVerified: z.boolean(),
  lightingOk: z.boolean().optional(),
  faceCentered: z.boolean().optional(),
  confidenceThreshold: z.coerce.number().min(0.5).max(0.99).default(0.8),
  eventIdentifier: z.string().trim().min(4).max(160).optional(),
  isSimulated: z.boolean().default(false),
  overrideUsed: z.boolean().default(false),
  attendanceTimestamp: z.string().datetime().optional(),
});

export const deviceWebhookEventSchema = z.object({
  deviceIdentifier: z.string().trim().min(2).max(120),
  branchId: z.string().uuid(),
  eventType: z.nativeEnum(BiometricType),
  eventIdentifier: z.string().trim().min(4).max(160),
  biometricReference: z.string().trim().min(6).max(256),
  confidenceScore: z.coerce.number().min(0).max(100).optional(),
  livenessPassed: z.boolean().default(true),
  attendanceTimestamp: z.string().datetime().optional(),
  isSimulated: z.boolean().default(false),
});

export const offlineBatchSyncSchema = z.object({
  deviceId: z.string().uuid(),
  events: z
    .array(
      z.object({
        eventType: z.nativeEnum(BiometricType),
        eventIdentifier: z.string().trim().min(4).max(160),
        biometricReference: z.string().trim().min(6).max(256),
        confidenceScore: z.coerce.number().min(0).max(100).optional(),
        livenessPassed: z.boolean().default(true),
        attendanceTimestamp: z.string().datetime(),
      })
    )
    .min(1)
    .max(200),
});

export const listBiometricEventsQuerySchema = z.object({
  branchId: z.string().uuid().optional(),
  memberId: z.string().uuid().optional(),
  eventType: z.nativeEnum(BiometricType).optional(),
  processingStatus: z.nativeEnum(BiometricEventStatus).optional(),
  includeSimulated: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => (v === undefined ? true : v === "true")),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});
