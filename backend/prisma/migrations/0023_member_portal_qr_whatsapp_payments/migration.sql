-- Add WhatsApp payment configuration fields to organizations
ALTER TABLE "organizations"
  ADD COLUMN IF NOT EXISTS "whatsappBusinessNumber" TEXT,
  ADD COLUMN IF NOT EXISTS "whatsappPaymentTemplate" TEXT;

-- Add member portal login tracking fields to members
ALTER TABLE "members"
  ADD COLUMN IF NOT EXISTS "portalRegisteredAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "lastPortalLoginAt" TIMESTAMP(3);

-- Create enums
DO $$ BEGIN
  CREATE TYPE "MemberOtpPurpose" AS ENUM ('PORTAL_LOGIN', 'ACCOUNT_RECOVERY');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE "MemberPaymentRequestStatus" AS ENUM ('PENDING', 'VERIFIED', 'REJECTED', 'CANCELLED');
EXCEPTION WHEN duplicate_object THEN null; END $$;

-- Table: branch_portal_qrs
CREATE TABLE IF NOT EXISTS "branch_portal_qrs" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organizationId" UUID NOT NULL,
  "branchId" UUID NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "tokenHint" TEXT NOT NULL,
  "qrVersion" INTEGER NOT NULL DEFAULT 1,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "generatedByUserId" UUID,
  "lastScannedAt" TIMESTAMP(3),
  "scanCount" INTEGER NOT NULL DEFAULT 0,
  "revokedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "branch_portal_qrs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "branch_portal_qrs_branchId_key" UNIQUE ("branchId"),
  CONSTRAINT "branch_portal_qrs_tokenHash_key" UNIQUE ("tokenHash"),
  CONSTRAINT "branch_portal_qrs_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "branch_portal_qrs_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "branch_portal_qrs_organizationId_branchId_idx" ON "branch_portal_qrs"("organizationId", "branchId");
CREATE INDEX IF NOT EXISTS "branch_portal_qrs_organizationId_isActive_idx" ON "branch_portal_qrs"("organizationId", "isActive");

-- Table: member_otp_challenges
CREATE TABLE IF NOT EXISTS "member_otp_challenges" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organizationId" UUID NOT NULL,
  "branchId" UUID NOT NULL,
  "memberId" UUID,
  "phoneNormalized" TEXT NOT NULL,
  "otpHash" TEXT NOT NULL,
  "purpose" "MemberOtpPurpose" NOT NULL DEFAULT 'PORTAL_LOGIN',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "maxAttempts" INTEGER NOT NULL DEFAULT 5,
  "resendCount" INTEGER NOT NULL DEFAULT 0,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "consumedAt" TIMESTAMP(3),
  "invalidatedAt" TIMESTAMP(3),
  "ipAddress" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "member_otp_challenges_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "member_otp_challenges_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "member_otp_challenges_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "member_otp_challenges_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "members"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "member_otp_challenges_organizationId_branchId_phoneNormalized_createdAt_idx" ON "member_otp_challenges"("organizationId", "branchId", "phoneNormalized", "createdAt");
CREATE INDEX IF NOT EXISTS "member_otp_challenges_expiresAt_idx" ON "member_otp_challenges"("expiresAt");

-- Table: member_portal_sessions
CREATE TABLE IF NOT EXISTS "member_portal_sessions" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organizationId" UUID NOT NULL,
  "branchId" UUID NOT NULL,
  "memberId" UUID NOT NULL,
  "refreshTokenHash" TEXT NOT NULL,
  "familyId" TEXT NOT NULL,
  "userAgent" TEXT,
  "ipAddress" TEXT,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "revokedAt" TIMESTAMP(3),
  "lastUsedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "member_portal_sessions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "member_portal_sessions_refreshTokenHash_key" UNIQUE ("refreshTokenHash"),
  CONSTRAINT "member_portal_sessions_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "member_portal_sessions_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "member_portal_sessions_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "members"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "member_portal_sessions_organizationId_branchId_memberId_idx" ON "member_portal_sessions"("organizationId", "branchId", "memberId");
CREATE INDEX IF NOT EXISTS "member_portal_sessions_familyId_idx" ON "member_portal_sessions"("familyId");

-- Table: member_payment_requests
CREATE TABLE IF NOT EXISTS "member_payment_requests" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organizationId" UUID NOT NULL,
  "branchId" UUID NOT NULL,
  "memberId" UUID NOT NULL,
  "membershipId" UUID,
  "invoiceId" UUID,
  "paymentId" UUID,
  "referenceNo" TEXT NOT NULL,
  "amountInr" DECIMAL(12, 2) NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'INR',
  "planName" TEXT,
  "channel" TEXT NOT NULL DEFAULT 'WHATSAPP',
  "whatsappNumber" TEXT NOT NULL,
  "messagePreview" TEXT NOT NULL,
  "status" "MemberPaymentRequestStatus" NOT NULL DEFAULT 'PENDING',
  "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "verifiedByUserId" UUID,
  "verifiedAt" TIMESTAMP(3),
  "verificationNotes" TEXT,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "member_payment_requests_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "member_payment_requests_organizationId_referenceNo_key" UNIQUE ("organizationId", "referenceNo"),
  CONSTRAINT "member_payment_requests_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "member_payment_requests_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "member_payment_requests_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "members"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "member_payment_requests_organizationId_branchId_status_requestedAt_idx" ON "member_payment_requests"("organizationId", "branchId", "status", "requestedAt");
CREATE INDEX IF NOT EXISTS "member_payment_requests_organizationId_memberId_requestedAt_idx" ON "member_payment_requests"("organizationId", "memberId", "requestedAt");

-- Table: member_portal_activities
CREATE TABLE IF NOT EXISTS "member_portal_activities" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organizationId" UUID NOT NULL,
  "branchId" UUID NOT NULL,
  "memberId" UUID NOT NULL,
  "action" TEXT NOT NULL,
  "metadata" JSONB,
  "ipAddress" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "member_portal_activities_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "member_portal_activities_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "member_portal_activities_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "member_portal_activities_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "members"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "member_portal_activities_organizationId_memberId_createdAt_idx" ON "member_portal_activities"("organizationId", "memberId", "createdAt");
