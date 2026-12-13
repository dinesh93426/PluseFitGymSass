-- CreateEnum
CREATE TYPE "WhatsAppProvider" AS ENUM ('META_CLOUD', 'SANDBOX');

-- CreateEnum
CREATE TYPE "WhatsAppConnectionStatus" AS ENUM ('CONNECTED', 'DISCONNECTED', 'ERROR', 'TOKEN_EXPIRED', 'PENDING_VERIFICATION');

-- CreateEnum
CREATE TYPE "WhatsAppTemplateCategory" AS ENUM ('UTILITY', 'MARKETING', 'AUTHENTICATION');

-- CreateEnum
CREATE TYPE "WhatsAppTemplateStatus" AS ENUM ('DRAFT', 'PENDING', 'APPROVED', 'REJECTED', 'PAUSED', 'DISABLED');

-- CreateEnum
CREATE TYPE "WhatsAppMessageDirection" AS ENUM ('OUTBOUND', 'INBOUND');

-- CreateEnum
CREATE TYPE "WhatsAppMessageType" AS ENUM ('TEXT', 'TEMPLATE', 'IMAGE', 'DOCUMENT', 'AUDIO', 'VIDEO');

-- CreateEnum
CREATE TYPE "WhatsAppMessageStatus" AS ENUM ('QUEUED', 'SCHEDULED', 'SENDING', 'SENT', 'DELIVERED', 'READ', 'FAILED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ConsentStatus" AS ENUM ('OPTED_IN', 'OPTED_OUT', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "AutomationTriggerEvent" AS ENUM ('MEMBER_CREATED', 'MEMBERSHIP_EXPIRING', 'MEMBERSHIP_EXPIRED', 'PAYMENT_SUCCESS', 'PAYMENT_OVERDUE', 'LEAD_CREATED', 'LEAD_ASSIGNED', 'FOLLOWUP_DUE', 'TRIAL_BOOKED', 'BIRTHDAY', 'MEMBER_INACTIVE');

-- CreateEnum
CREATE TYPE "AutomationAudience" AS ENUM ('MEMBERS', 'LEADS', 'BOTH');

-- CreateEnum
CREATE TYPE "AutomationStatus" AS ENUM ('DRAFT', 'ACTIVE', 'PAUSED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "AutomationExecutionStatus" AS ENUM ('PENDING', 'SCHEDULED', 'PROCESSING', 'COMPLETED', 'SKIPPED', 'FAILED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "BackgroundJobStatus" AS ENUM ('QUEUED', 'DELAYED', 'PROCESSING', 'RETRYING', 'COMPLETED', 'FAILED', 'CANCELLED');

-- CreateTable
CREATE TABLE "whatsapp_connections" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "provider" "WhatsAppProvider" NOT NULL DEFAULT 'META_CLOUD',
    "wabaId" TEXT NOT NULL,
    "phoneNumberId" TEXT NOT NULL,
    "displayPhoneNumber" TEXT NOT NULL,
    "verifiedBusinessName" TEXT NOT NULL,
    "status" "WhatsAppConnectionStatus" NOT NULL DEFAULT 'PENDING_VERIFICATION',
    "encryptedAccessToken" TEXT NOT NULL,
    "tokenHint" TEXT NOT NULL,
    "tokenExpiresAt" TIMESTAMP(3),
    "webhookConfigured" BOOLEAN NOT NULL DEFAULT false,
    "webhookVerifyHint" TEXT,
    "lastTestedAt" TIMESTAMP(3),
    "lastSyncedAt" TIMESTAMP(3),
    "lastError" TEXT,
    "connectedByUserId" UUID,
    "disconnectedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "whatsapp_connections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "whatsapp_templates" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "connectionId" UUID,
    "name" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "templateKey" TEXT,
    "category" "WhatsAppTemplateCategory" NOT NULL DEFAULT 'UTILITY',
    "language" TEXT NOT NULL DEFAULT 'en',
    "headerType" TEXT,
    "headerText" TEXT,
    "bodyText" TEXT NOT NULL,
    "footerText" TEXT,
    "buttonsJson" JSONB NOT NULL DEFAULT '[]',
    "variables" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "sampleValuesJson" JSONB NOT NULL DEFAULT '{}',
    "metaTemplateId" TEXT,
    "approvalStatus" "WhatsAppTemplateStatus" NOT NULL DEFAULT 'DRAFT',
    "rejectionReason" TEXT,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "lastSyncedAt" TIMESTAMP(3),
    "createdByUserId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "whatsapp_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "whatsapp_consents" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "memberId" UUID,
    "leadId" UUID,
    "phone" TEXT NOT NULL,
    "transactionalStatus" "ConsentStatus" NOT NULL DEFAULT 'OPTED_IN',
    "promotionalStatus" "ConsentStatus" NOT NULL DEFAULT 'UNKNOWN',
    "optedOut" BOOLEAN NOT NULL DEFAULT false,
    "optOutReason" TEXT,
    "optOutAt" TIMESTAMP(3),
    "optInSource" TEXT,
    "optInAt" TIMESTAMP(3),
    "lastInboundAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "whatsapp_consents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "whatsapp_messages" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID,
    "connectionId" UUID,
    "templateId" UUID,
    "automationExecutionId" UUID,
    "memberId" UUID,
    "leadId" UUID,
    "direction" "WhatsAppMessageDirection" NOT NULL DEFAULT 'OUTBOUND',
    "messageType" "WhatsAppMessageType" NOT NULL DEFAULT 'TEMPLATE',
    "recipientPhone" TEXT NOT NULL,
    "senderPhone" TEXT,
    "textBody" TEXT,
    "templateName" TEXT,
    "templateParamsJson" JSONB,
    "mediaUrl" TEXT,
    "mediaCaption" TEXT,
    "metaMessageId" TEXT,
    "idempotencyKey" TEXT,
    "dedupKey" TEXT,
    "status" "WhatsAppMessageStatus" NOT NULL DEFAULT 'QUEUED',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 4,
    "scheduledFor" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "deliveredAt" TIMESTAMP(3),
    "readAt" TIMESTAMP(3),
    "failedAt" TIMESTAMP(3),
    "errorCode" TEXT,
    "errorMessage" TEXT,
    "providerResponseJson" JSONB,
    "createdByUserId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "whatsapp_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "whatsapp_webhook_events" (
    "id" UUID NOT NULL,
    "organizationId" UUID,
    "eventKey" TEXT NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'META_CLOUD',
    "eventType" TEXT NOT NULL,
    "phoneNumberId" TEXT,
    "wabaId" TEXT,
    "metaMessageId" TEXT,
    "payloadJson" JSONB NOT NULL,
    "processingStatus" TEXT NOT NULL DEFAULT 'PROCESSED',
    "errorMessage" TEXT,
    "processedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "whatsapp_webhook_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "automations" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID,
    "templateId" UUID,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "triggerEvent" "AutomationTriggerEvent" NOT NULL,
    "targetAudience" "AutomationAudience" NOT NULL DEFAULT 'BOTH',
    "delayMinutes" INTEGER NOT NULL DEFAULT 0,
    "triggerOffsetDays" INTEGER,
    "conditionsJson" JSONB NOT NULL DEFAULT '{}',
    "status" "AutomationStatus" NOT NULL DEFAULT 'DRAFT',
    "isSystemDefault" BOOLEAN NOT NULL DEFAULT false,
    "lastTriggeredAt" TIMESTAMP(3),
    "executionCount" INTEGER NOT NULL DEFAULT 0,
    "createdByUserId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "automations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "automation_executions" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID,
    "automationId" UUID NOT NULL,
    "memberId" UUID,
    "leadId" UUID,
    "membershipId" UUID,
    "paymentId" UUID,
    "followUpId" UUID,
    "trialId" UUID,
    "dedupKey" TEXT NOT NULL,
    "status" "AutomationExecutionStatus" NOT NULL DEFAULT 'PENDING',
    "scheduledFor" TIMESTAMP(3),
    "executedAt" TIMESTAMP(3),
    "skipReason" TEXT,
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "automation_executions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "automation_logs" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "automationId" UUID NOT NULL,
    "executionId" UUID,
    "whatsappMessageId" UUID,
    "level" TEXT NOT NULL DEFAULT 'INFO',
    "event" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "metadataJson" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "automation_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "scheduled_notifications" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID,
    "memberId" UUID,
    "leadId" UUID,
    "automationExecutionId" UUID,
    "channel" "CommunicationChannel" NOT NULL DEFAULT 'WHATSAPP',
    "title" TEXT NOT NULL,
    "payloadJson" JSONB NOT NULL,
    "scheduledFor" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "jobRecordId" UUID,
    "dispatchedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "scheduled_notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "background_job_records" (
    "id" UUID NOT NULL,
    "organizationId" UUID,
    "queueName" TEXT NOT NULL,
    "jobName" TEXT NOT NULL,
    "bullJobId" TEXT,
    "dedupKey" TEXT,
    "payloadJson" JSONB NOT NULL DEFAULT '{}',
    "status" "BackgroundJobStatus" NOT NULL DEFAULT 'QUEUED',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 4,
    "delayMs" INTEGER NOT NULL DEFAULT 0,
    "scheduledFor" TIMESTAMP(3),
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "failedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "nextRetryAt" TIMESTAMP(3),
    "lastError" TEXT,
    "resultJson" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "background_job_records_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "whatsapp_connections_organizationId_key" ON "whatsapp_connections"("organizationId");

-- CreateIndex
CREATE INDEX "whatsapp_connections_phoneNumberId_idx" ON "whatsapp_connections"("phoneNumberId");

-- CreateIndex
CREATE INDEX "whatsapp_connections_wabaId_idx" ON "whatsapp_connections"("wabaId");

-- CreateIndex
CREATE INDEX "whatsapp_connections_status_idx" ON "whatsapp_connections"("status");

-- CreateIndex
CREATE INDEX "whatsapp_templates_organizationId_category_approvalStatus_idx" ON "whatsapp_templates"("organizationId", "category", "approvalStatus");

-- CreateIndex
CREATE INDEX "whatsapp_templates_organizationId_templateKey_idx" ON "whatsapp_templates"("organizationId", "templateKey");

-- CreateIndex
CREATE UNIQUE INDEX "whatsapp_templates_organizationId_name_language_key" ON "whatsapp_templates"("organizationId", "name", "language");

-- CreateIndex
CREATE INDEX "whatsapp_consents_organizationId_memberId_idx" ON "whatsapp_consents"("organizationId", "memberId");

-- CreateIndex
CREATE INDEX "whatsapp_consents_organizationId_leadId_idx" ON "whatsapp_consents"("organizationId", "leadId");

-- CreateIndex
CREATE INDEX "whatsapp_consents_organizationId_optedOut_idx" ON "whatsapp_consents"("organizationId", "optedOut");

-- CreateIndex
CREATE UNIQUE INDEX "whatsapp_consents_organizationId_phone_key" ON "whatsapp_consents"("organizationId", "phone");

-- CreateIndex
CREATE INDEX "whatsapp_messages_organizationId_status_createdAt_idx" ON "whatsapp_messages"("organizationId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "whatsapp_messages_organizationId_branchId_status_idx" ON "whatsapp_messages"("organizationId", "branchId", "status");

-- CreateIndex
CREATE INDEX "whatsapp_messages_organizationId_memberId_idx" ON "whatsapp_messages"("organizationId", "memberId");

-- CreateIndex
CREATE INDEX "whatsapp_messages_organizationId_leadId_idx" ON "whatsapp_messages"("organizationId", "leadId");

-- CreateIndex
CREATE INDEX "whatsapp_messages_metaMessageId_idx" ON "whatsapp_messages"("metaMessageId");

-- CreateIndex
CREATE UNIQUE INDEX "whatsapp_messages_organizationId_idempotencyKey_key" ON "whatsapp_messages"("organizationId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "whatsapp_messages_organizationId_dedupKey_key" ON "whatsapp_messages"("organizationId", "dedupKey");

-- CreateIndex
CREATE UNIQUE INDEX "whatsapp_messages_organizationId_metaMessageId_key" ON "whatsapp_messages"("organizationId", "metaMessageId");

-- CreateIndex
CREATE UNIQUE INDEX "whatsapp_webhook_events_eventKey_key" ON "whatsapp_webhook_events"("eventKey");

-- CreateIndex
CREATE INDEX "whatsapp_webhook_events_organizationId_createdAt_idx" ON "whatsapp_webhook_events"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "whatsapp_webhook_events_phoneNumberId_idx" ON "whatsapp_webhook_events"("phoneNumberId");

-- CreateIndex
CREATE INDEX "whatsapp_webhook_events_metaMessageId_idx" ON "whatsapp_webhook_events"("metaMessageId");

-- CreateIndex
CREATE INDEX "automations_organizationId_triggerEvent_status_idx" ON "automations"("organizationId", "triggerEvent", "status");

-- CreateIndex
CREATE INDEX "automations_organizationId_branchId_status_idx" ON "automations"("organizationId", "branchId", "status");

-- CreateIndex
CREATE INDEX "automation_executions_organizationId_automationId_status_idx" ON "automation_executions"("organizationId", "automationId", "status");

-- CreateIndex
CREATE INDEX "automation_executions_organizationId_scheduledFor_status_idx" ON "automation_executions"("organizationId", "scheduledFor", "status");

-- CreateIndex
CREATE UNIQUE INDEX "automation_executions_organizationId_dedupKey_key" ON "automation_executions"("organizationId", "dedupKey");

-- CreateIndex
CREATE INDEX "automation_logs_organizationId_automationId_createdAt_idx" ON "automation_logs"("organizationId", "automationId", "createdAt");

-- CreateIndex
CREATE INDEX "automation_logs_executionId_idx" ON "automation_logs"("executionId");

-- CreateIndex
CREATE INDEX "scheduled_notifications_organizationId_status_scheduledFor_idx" ON "scheduled_notifications"("organizationId", "status", "scheduledFor");

-- CreateIndex
CREATE INDEX "background_job_records_queueName_status_scheduledFor_idx" ON "background_job_records"("queueName", "status", "scheduledFor");

-- CreateIndex
CREATE INDEX "background_job_records_organizationId_status_idx" ON "background_job_records"("organizationId", "status");

-- CreateIndex
CREATE INDEX "background_job_records_bullJobId_idx" ON "background_job_records"("bullJobId");

-- CreateIndex
CREATE UNIQUE INDEX "background_job_records_queueName_dedupKey_key" ON "background_job_records"("queueName", "dedupKey");

-- AddForeignKey
ALTER TABLE "whatsapp_connections" ADD CONSTRAINT "whatsapp_connections_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "whatsapp_templates" ADD CONSTRAINT "whatsapp_templates_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "whatsapp_templates" ADD CONSTRAINT "whatsapp_templates_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "whatsapp_connections"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "whatsapp_consents" ADD CONSTRAINT "whatsapp_consents_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "whatsapp_consents" ADD CONSTRAINT "whatsapp_consents_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "members"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "whatsapp_consents" ADD CONSTRAINT "whatsapp_consents_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "leads"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "whatsapp_messages" ADD CONSTRAINT "whatsapp_messages_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "whatsapp_messages" ADD CONSTRAINT "whatsapp_messages_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "whatsapp_messages" ADD CONSTRAINT "whatsapp_messages_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "whatsapp_connections"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "whatsapp_messages" ADD CONSTRAINT "whatsapp_messages_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "whatsapp_templates"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "whatsapp_messages" ADD CONSTRAINT "whatsapp_messages_automationExecutionId_fkey" FOREIGN KEY ("automationExecutionId") REFERENCES "automation_executions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "whatsapp_messages" ADD CONSTRAINT "whatsapp_messages_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "members"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "whatsapp_messages" ADD CONSTRAINT "whatsapp_messages_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "leads"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "whatsapp_webhook_events" ADD CONSTRAINT "whatsapp_webhook_events_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "automations" ADD CONSTRAINT "automations_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "automations" ADD CONSTRAINT "automations_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "automations" ADD CONSTRAINT "automations_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "whatsapp_templates"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "automation_executions" ADD CONSTRAINT "automation_executions_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "automation_executions" ADD CONSTRAINT "automation_executions_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "automation_executions" ADD CONSTRAINT "automation_executions_automationId_fkey" FOREIGN KEY ("automationId") REFERENCES "automations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "automation_executions" ADD CONSTRAINT "automation_executions_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "members"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "automation_executions" ADD CONSTRAINT "automation_executions_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "leads"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "automation_logs" ADD CONSTRAINT "automation_logs_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "automation_logs" ADD CONSTRAINT "automation_logs_automationId_fkey" FOREIGN KEY ("automationId") REFERENCES "automations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "automation_logs" ADD CONSTRAINT "automation_logs_executionId_fkey" FOREIGN KEY ("executionId") REFERENCES "automation_executions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "automation_logs" ADD CONSTRAINT "automation_logs_whatsappMessageId_fkey" FOREIGN KEY ("whatsappMessageId") REFERENCES "whatsapp_messages"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scheduled_notifications" ADD CONSTRAINT "scheduled_notifications_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scheduled_notifications" ADD CONSTRAINT "scheduled_notifications_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scheduled_notifications" ADD CONSTRAINT "scheduled_notifications_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "members"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scheduled_notifications" ADD CONSTRAINT "scheduled_notifications_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "leads"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scheduled_notifications" ADD CONSTRAINT "scheduled_notifications_automationExecutionId_fkey" FOREIGN KEY ("automationExecutionId") REFERENCES "automation_executions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scheduled_notifications" ADD CONSTRAINT "scheduled_notifications_jobRecordId_fkey" FOREIGN KEY ("jobRecordId") REFERENCES "background_job_records"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "background_job_records" ADD CONSTRAINT "background_job_records_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

