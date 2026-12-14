ALTER TABLE "whatsapp_connections"
  ADD COLUMN "lastConnectedAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "whatsapp_connections_phoneNumberId_key"
  ON "whatsapp_connections"("phoneNumberId");
CREATE UNIQUE INDEX "whatsapp_connections_wabaId_key"
  ON "whatsapp_connections"("wabaId");

CREATE TABLE "whatsapp_campaigns" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "connectionId" UUID NOT NULL,
  "templateId" UUID NOT NULL,
  "branchId" UUID,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "audienceType" TEXT NOT NULL,
  "audienceFilter" JSONB NOT NULL DEFAULT '{}',
  "status" "CampaignStatus" NOT NULL DEFAULT 'DRAFT',
  "scheduledAt" TIMESTAMP(3),
  "audienceSize" INTEGER NOT NULL DEFAULT 0,
  "idempotencyKey" TEXT,
  "createdByUserId" UUID,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "whatsapp_campaigns_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "whatsapp_campaigns_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "whatsapp_campaigns_connectionId_fkey"
    FOREIGN KEY ("connectionId") REFERENCES "whatsapp_connections"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "whatsapp_campaigns_templateId_fkey"
    FOREIGN KEY ("templateId") REFERENCES "whatsapp_templates"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "whatsapp_campaigns_organizationId_idempotencyKey_key"
  ON "whatsapp_campaigns"("organizationId", "idempotencyKey");
CREATE INDEX "whatsapp_campaigns_organizationId_status_scheduledAt_idx"
  ON "whatsapp_campaigns"("organizationId", "status", "scheduledAt");
CREATE INDEX "whatsapp_campaigns_organizationId_createdAt_idx"
  ON "whatsapp_campaigns"("organizationId", "createdAt");
CREATE INDEX "whatsapp_campaigns_organizationId_branchId_status_idx"
  ON "whatsapp_campaigns"("organizationId", "branchId", "status");

ALTER TABLE "whatsapp_messages"
  ADD COLUMN "campaignId" UUID;
ALTER TABLE "whatsapp_messages"
  ADD CONSTRAINT "whatsapp_messages_campaignId_fkey"
  FOREIGN KEY ("campaignId") REFERENCES "whatsapp_campaigns"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "whatsapp_messages_organizationId_campaignId_status_idx"
  ON "whatsapp_messages"("organizationId", "campaignId", "status");
