ALTER TYPE "AttendanceMethod" ADD VALUE IF NOT EXISTS 'FINGERPRINT';
ALTER TYPE "AttendanceMethod" ADD VALUE IF NOT EXISTS 'FACE_RECOGNITION';

DO $$ BEGIN
  CREATE TYPE "BiometricType" AS ENUM ('FINGERPRINT', 'FACE_RECOGNITION');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "BiometricDeviceType" AS ENUM ('FINGERPRINT_SCANNER', 'FACE_CAMERA', 'DUAL_TERMINAL');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "BiometricEnrollmentStatus" AS ENUM ('PENDING', 'REGISTERED', 'REVOKED', 'DELETED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "BiometricConnectionStatus" AS ENUM ('ONLINE', 'OFFLINE', 'DISCONNECTED', 'SYNCING');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "BiometricEventStatus" AS ENUM ('PROCESSED', 'REJECTED', 'DUPLICATE', 'UNKNOWN_MEMBER', 'FAILED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "members"
  ADD COLUMN IF NOT EXISTS "biometricConsentGiven" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "biometricConsentAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "biometricConsentText" TEXT,
  ADD COLUMN IF NOT EXISTS "biometricRetentionUntil" TIMESTAMP(3);

CREATE TABLE IF NOT EXISTS "biometric_devices" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organizationId" UUID NOT NULL,
  "branchId" UUID NOT NULL,
  "deviceName" TEXT NOT NULL,
  "deviceType" "BiometricDeviceType" NOT NULL,
  "vendor" TEXT NOT NULL DEFAULT 'SIMULATION',
  "deviceIdentifier" TEXT NOT NULL,
  "apiEndpoint" TEXT,
  "encryptedApiSecret" TEXT,
  "connectionStatus" "BiometricConnectionStatus" NOT NULL DEFAULT 'ONLINE',
  "isSimulationMode" BOOLEAN NOT NULL DEFAULT false,
  "lastSyncAt" TIMESTAMP(3),
  "metadataJson" JSONB NOT NULL DEFAULT '{}',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deletedAt" TIMESTAMP(3),
  CONSTRAINT "biometric_devices_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "biometric_devices_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "biometric_devices_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "biometric_devices_organizationId_branchId_deviceIdentifier_key"
  ON "biometric_devices"("organizationId", "branchId", "deviceIdentifier");
CREATE INDEX IF NOT EXISTS "biometric_devices_organizationId_branchId_connectionStatus_idx"
  ON "biometric_devices"("organizationId", "branchId", "connectionStatus");
CREATE INDEX IF NOT EXISTS "biometric_devices_organizationId_deviceType_deletedAt_idx"
  ON "biometric_devices"("organizationId", "deviceType", "deletedAt");

CREATE TABLE IF NOT EXISTS "biometric_enrollments" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organizationId" UUID NOT NULL,
  "branchId" UUID NOT NULL,
  "memberId" UUID NOT NULL,
  "enrollmentType" "BiometricType" NOT NULL,
  "deviceId" UUID,
  "fingerIndex" INTEGER,
  "fingerLabel" TEXT,
  "biometricReference" TEXT NOT NULL,
  "encryptedTemplate" TEXT NOT NULL,
  "templateHash" TEXT NOT NULL,
  "sdkProvider" TEXT NOT NULL DEFAULT 'VYQORA_MODULAR_SDK',
  "qualityScore" DOUBLE PRECISION,
  "livenessVerified" BOOLEAN NOT NULL DEFAULT false,
  "enrollmentStatus" "BiometricEnrollmentStatus" NOT NULL DEFAULT 'REGISTERED',
  "isSimulated" BOOLEAN NOT NULL DEFAULT false,
  "enrolledByUserId" UUID,
  "enrolledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "revokedAt" TIMESTAMP(3),
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "biometric_enrollments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "biometric_enrollments_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "biometric_enrollments_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "biometric_enrollments_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "members"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "biometric_enrollments_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "biometric_devices"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "biometric_enrollments_enrolledByUserId_fkey" FOREIGN KEY ("enrolledByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "biometric_enrollments_organizationId_branchId_enrollmentType_enr_idx"
  ON "biometric_enrollments"("organizationId", "branchId", "enrollmentType", "enrollmentStatus");
CREATE INDEX IF NOT EXISTS "biometric_enrollments_organizationId_memberId_enrollmentType_idx"
  ON "biometric_enrollments"("organizationId", "memberId", "enrollmentType");
CREATE INDEX IF NOT EXISTS "biometric_enrollments_organizationId_branchId_templateHash_idx"
  ON "biometric_enrollments"("organizationId", "branchId", "templateHash");

CREATE TABLE IF NOT EXISTS "biometric_events" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organizationId" UUID NOT NULL,
  "branchId" UUID NOT NULL,
  "memberId" UUID,
  "deviceId" UUID,
  "attendanceId" UUID,
  "eventType" "BiometricType" NOT NULL,
  "eventIdentifier" TEXT NOT NULL,
  "confidenceScore" DOUBLE PRECISION,
  "livenessScore" DOUBLE PRECISION,
  "livenessPassed" BOOLEAN NOT NULL DEFAULT false,
  "isSimulated" BOOLEAN NOT NULL DEFAULT false,
  "processingStatus" "BiometricEventStatus" NOT NULL,
  "rejectionReason" TEXT,
  "rawPayloadSummary" JSONB,
  "attendanceTimestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "biometric_events_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "biometric_events_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "biometric_events_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "biometric_events_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "members"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "biometric_events_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "biometric_devices"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "biometric_events_attendanceId_fkey" FOREIGN KEY ("attendanceId") REFERENCES "attendance"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "biometric_events_organizationId_eventIdentifier_key"
  ON "biometric_events"("organizationId", "eventIdentifier");
CREATE INDEX IF NOT EXISTS "biometric_events_organizationId_branchId_attendanceTimestamp_idx"
  ON "biometric_events"("organizationId", "branchId", "attendanceTimestamp");
CREATE INDEX IF NOT EXISTS "biometric_events_organizationId_processingStatus_eventType_idx"
  ON "biometric_events"("organizationId", "processingStatus", "eventType");

CREATE TABLE IF NOT EXISTS "biometric_audit_logs" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organizationId" UUID NOT NULL,
  "branchId" UUID NOT NULL,
  "memberId" UUID,
  "actorUserId" UUID,
  "deviceId" UUID,
  "action" TEXT NOT NULL,
  "enrollmentType" "BiometricType",
  "details" JSONB,
  "ipAddress" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "biometric_audit_logs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "biometric_audit_logs_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "biometric_audit_logs_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "biometric_audit_logs_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "members"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "biometric_audit_logs_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "biometric_audit_logs_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "biometric_devices"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "biometric_audit_logs_organizationId_branchId_createdAt_idx"
  ON "biometric_audit_logs"("organizationId", "branchId", "createdAt");
CREATE INDEX IF NOT EXISTS "biometric_audit_logs_organizationId_memberId_createdAt_idx"
  ON "biometric_audit_logs"("organizationId", "memberId", "createdAt");
