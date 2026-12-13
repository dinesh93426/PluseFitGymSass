-- AlterTable: organizations onboarding, branding, localization, and suspension fields
ALTER TABLE "organizations"
  ADD COLUMN IF NOT EXISTS "logoUrl" TEXT,
  ADD COLUMN IF NOT EXISTS "brandColor" TEXT DEFAULT '#075B55',
  ADD COLUMN IF NOT EXISTS "currency" TEXT NOT NULL DEFAULT 'INR',
  ADD COLUMN IF NOT EXISTS "locale" TEXT NOT NULL DEFAULT 'en-IN',
  ADD COLUMN IF NOT EXISTS "onboardingCompleted" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "onboardingStep" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "onboardingStateJson" JSONB,
  ADD COLUMN IF NOT EXISTS "onboardingCompletedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "suspendedReason" TEXT,
  ADD COLUMN IF NOT EXISTS "suspendedAt" TIMESTAMP(3);

-- Enums
DO $$ BEGIN
  CREATE TYPE "EmailDeliveryStatus" AS ENUM ('QUEUED', 'SENT', 'FAILED');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE "DataImportEntityType" AS ENUM ('MEMBERS', 'MEMBERSHIP_PLANS', 'ACTIVE_MEMBERSHIPS', 'PAYMENT_HISTORY', 'OUTSTANDING_BALANCES', 'LEADS', 'STAFF');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE "DataImportStatus" AS ENUM ('DRY_RUN', 'PROCESSING', 'COMPLETED', 'PARTIAL', 'FAILED');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE "SupportTicketCategory" AS ENUM ('SUPPORT', 'BUG', 'FEEDBACK', 'ACCOUNT_DELETION', 'DATA_EXPORT');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE "SupportTicketPriority" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE "SupportTicketStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE "ConsentType" AS ENUM ('PRIVACY_POLICY', 'TERMS_OF_SERVICE', 'WHATSAPP_MARKETING', 'EMAIL_NOTIFICATIONS');
EXCEPTION WHEN duplicate_object THEN null; END $$;

-- Table: email_delivery_logs
CREATE TABLE IF NOT EXISTS "email_delivery_logs" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organizationId" UUID,
  "toEmail" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "subject" TEXT NOT NULL,
  "status" "EmailDeliveryStatus" NOT NULL DEFAULT 'QUEUED',
  "providerMessageId" TEXT,
  "errorMessage" TEXT,
  "sentAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "email_delivery_logs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "email_delivery_logs_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "email_delivery_logs_organizationId_status_createdAt_idx" ON "email_delivery_logs"("organizationId", "status", "createdAt");
CREATE INDEX IF NOT EXISTS "email_delivery_logs_status_createdAt_idx" ON "email_delivery_logs"("status", "createdAt");

-- Table: data_import_jobs
CREATE TABLE IF NOT EXISTS "data_import_jobs" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organizationId" UUID NOT NULL,
  "branchId" UUID,
  "uploadedByUserId" UUID NOT NULL,
  "entityType" "DataImportEntityType" NOT NULL,
  "fileName" TEXT NOT NULL,
  "status" "DataImportStatus" NOT NULL DEFAULT 'DRY_RUN',
  "totalRows" INTEGER NOT NULL DEFAULT 0,
  "validRows" INTEGER NOT NULL DEFAULT 0,
  "importedRows" INTEGER NOT NULL DEFAULT 0,
  "skippedRows" INTEGER NOT NULL DEFAULT 0,
  "failedRows" INTEGER NOT NULL DEFAULT 0,
  "columnMappingJson" JSONB NOT NULL DEFAULT '{}',
  "errorsJson" JSONB NOT NULL DEFAULT '[]',
  "summaryJson" JSONB NOT NULL DEFAULT '{}',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" TIMESTAMP(3),
  CONSTRAINT "data_import_jobs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "data_import_jobs_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "data_import_jobs_organizationId_entityType_createdAt_idx" ON "data_import_jobs"("organizationId", "entityType", "createdAt");

-- Table: support_tickets
CREATE TABLE IF NOT EXISTS "support_tickets" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organizationId" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "ticketNumber" TEXT NOT NULL,
  "category" "SupportTicketCategory" NOT NULL DEFAULT 'SUPPORT',
  "priority" "SupportTicketPriority" NOT NULL DEFAULT 'MEDIUM',
  "status" "SupportTicketStatus" NOT NULL DEFAULT 'OPEN',
  "subject" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "pageUrl" TEXT,
  "resolutionNotes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "support_tickets_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "support_tickets_ticketNumber_key" UNIQUE ("ticketNumber"),
  CONSTRAINT "support_tickets_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "support_tickets_organizationId_status_createdAt_idx" ON "support_tickets"("organizationId", "status", "createdAt");

-- Table: platform_settings
CREATE TABLE IF NOT EXISTS "platform_settings" (
  "key" TEXT NOT NULL,
  "valueJson" JSONB NOT NULL DEFAULT '{}',
  "updatedByUserId" UUID,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "platform_settings_pkey" PRIMARY KEY ("key")
);

-- Table: user_consent_records
CREATE TABLE IF NOT EXISTS "user_consent_records" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organizationId" UUID NOT NULL,
  "userId" UUID,
  "memberId" UUID,
  "consentType" "ConsentType" NOT NULL,
  "version" TEXT NOT NULL DEFAULT '1.0',
  "granted" BOOLEAN NOT NULL DEFAULT true,
  "ipAddress" TEXT,
  "grantedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "revokedAt" TIMESTAMP(3),
  CONSTRAINT "user_consent_records_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "user_consent_records_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "user_consent_records_organizationId_consentType_userId_idx" ON "user_consent_records"("organizationId", "consentType", "userId");
CREATE INDEX IF NOT EXISTS "user_consent_records_organizationId_memberId_idx" ON "user_consent_records"("organizationId", "memberId");
