-- AlterTable
ALTER TABLE "attendance" ADD COLUMN     "attendanceDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "cancelReason" TEXT,
ADD COLUMN     "cancelledAt" TIMESTAMP(3),
ADD COLUMN     "cancelledByUserId" UUID,
ADD COLUMN     "checkOutMethod" "AttendanceMethod",
ADD COLUMN     "durationMinutes" INTEGER,
ADD COLUMN     "manualReason" TEXT,
ADD COLUMN     "notes" TEXT,
ADD COLUMN     "recordedByUserId" UUID,
ALTER COLUMN "method" SET DEFAULT 'QR_CODE',
ALTER COLUMN "status" SET DEFAULT 'CHECKED_IN';

-- CreateTable
CREATE TABLE "member_qr_credentials" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "memberId" UUID NOT NULL,
    "branchId" UUID,
    "tokenHash" TEXT NOT NULL,
    "tokenPrefix" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "expiresAt" TIMESTAMP(3),
    "lastUsedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "revokedByUserId" UUID,
    "revokeReason" TEXT,
    "createdByUserId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "member_qr_credentials_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attendance_settings" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "gracePeriodDays" INTEGER NOT NULL DEFAULT 0,
    "allowExpiredOverride" BOOLEAN NOT NULL DEFAULT false,
    "allowFrozenCheckIn" BOOLEAN NOT NULL DEFAULT false,
    "allowPendingPaymentCheckIn" BOOLEAN NOT NULL DEFAULT false,
    "enforceBranchMatch" BOOLEAN NOT NULL DEFAULT true,
    "requireBranchSpecificQr" BOOLEAN NOT NULL DEFAULT false,
    "autoCheckoutHours" INTEGER NOT NULL DEFAULT 12,
    "maxOccupancyPerBranch" INTEGER NOT NULL DEFAULT 250,
    "lowAttendanceInactiveDays" INTEGER NOT NULL DEFAULT 14,
    "declineDropPctThreshold" INTEGER NOT NULL DEFAULT 40,
    "notifyOnCheckIn" BOOLEAN NOT NULL DEFAULT true,
    "notifyOnCheckOut" BOOLEAN NOT NULL DEFAULT false,
    "notifyOnRejectedCheckIn" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "attendance_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attendance_audit_logs" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "attendanceId" UUID,
    "memberId" UUID NOT NULL,
    "actorUserId" UUID,
    "action" TEXT NOT NULL,
    "reason" TEXT,
    "previousData" JSONB,
    "newData" JSONB,
    "ipAddress" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "attendance_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "member_qr_credentials_tokenHash_key" ON "member_qr_credentials"("tokenHash");

-- CreateIndex
CREATE INDEX "member_qr_credentials_organizationId_memberId_isActive_idx" ON "member_qr_credentials"("organizationId", "memberId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "attendance_settings_organizationId_key" ON "attendance_settings"("organizationId");

-- CreateIndex
CREATE INDEX "attendance_audit_logs_organizationId_memberId_createdAt_idx" ON "attendance_audit_logs"("organizationId", "memberId", "createdAt");

-- CreateIndex
CREATE INDEX "attendance_audit_logs_attendanceId_idx" ON "attendance_audit_logs"("attendanceId");

-- CreateIndex
CREATE INDEX "attendance_organizationId_attendanceDate_status_idx" ON "attendance"("organizationId", "attendanceDate", "status");

-- CreateIndex
CREATE INDEX "attendance_organizationId_memberId_status_idx" ON "attendance"("organizationId", "memberId", "status");

-- AddForeignKey
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_recordedByUserId_fkey" FOREIGN KEY ("recordedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member_qr_credentials" ADD CONSTRAINT "member_qr_credentials_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member_qr_credentials" ADD CONSTRAINT "member_qr_credentials_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "members"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member_qr_credentials" ADD CONSTRAINT "member_qr_credentials_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_settings" ADD CONSTRAINT "attendance_settings_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_audit_logs" ADD CONSTRAINT "attendance_audit_logs_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_audit_logs" ADD CONSTRAINT "attendance_audit_logs_attendanceId_fkey" FOREIGN KEY ("attendanceId") REFERENCES "attendance"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_audit_logs" ADD CONSTRAINT "attendance_audit_logs_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "members"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_audit_logs" ADD CONSTRAINT "attendance_audit_logs_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- PartialUniqueIndex: prevent simultaneous CHECKED_IN attendance per member in an organization
CREATE UNIQUE INDEX "attendance_one_active_checkin_per_member_idx" ON "attendance"("organizationId", "memberId") WHERE "status" = 'CHECKED_IN';
