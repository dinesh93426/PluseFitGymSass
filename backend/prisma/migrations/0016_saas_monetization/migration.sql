-- CreateEnum
CREATE TYPE "SaaSInvoiceStatus" AS ENUM ('DRAFT', 'OPEN', 'PAID', 'VOID', 'UNCOLLECTIBLE');

-- CreateEnum
CREATE TYPE "CouponDiscountType" AS ENUM ('PERCENTAGE', 'FIXED_AMOUNT');

-- CreateEnum
CREATE TYPE "CouponAppliesTo" AS ENUM ('FIRST_CYCLE', 'ANNUAL');

-- CreateEnum
CREATE TYPE "SalesProspectStatus" AS ENUM ('NEW', 'CONTACTED', 'INTERESTED', 'DEMO_SCHEDULED', 'DEMO_COMPLETED', 'TRIAL_STARTED', 'CONVERTED', 'NOT_INTERESTED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "SubscriptionStatus" ADD VALUE 'EXPIRED';
ALTER TYPE "SubscriptionStatus" ADD VALUE 'SUSPENDED';
ALTER TYPE "SubscriptionStatus" ADD VALUE 'UNPAID';
ALTER TYPE "SubscriptionStatus" ADD VALUE 'GRACE';

-- AlterTable
ALTER TABLE "subscription_plans" ADD COLUMN     "billingCycleDefault" "SubscriptionCycle" NOT NULL DEFAULT 'MONTHLY',
ADD COLUMN     "currency" TEXT NOT NULL DEFAULT 'INR',
ADD COLUMN     "entitlements" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN     "isCustom" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "isPublic" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "maxAiTokensPerMonth" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "maxStaff" INTEGER NOT NULL DEFAULT 5,
ADD COLUMN     "maxWhatsappMessages" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "providerPlanIds" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN     "sortOrder" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "storageGb" INTEGER NOT NULL DEFAULT 10,
ADD COLUMN     "trialDays" INTEGER NOT NULL DEFAULT 14,
ADD COLUMN     "trialEligible" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "organization_subscriptions" ADD COLUMN     "billingAddress" JSONB,
ADD COLUMN     "billingEmail" TEXT,
ADD COLUMN     "billingName" TEXT,
ADD COLUMN     "cancelAtPeriodEnd" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "cancellationReason" TEXT,
ADD COLUMN     "cancelledAt" TIMESTAMP(3),
ADD COLUMN     "gracePeriodEnd" TIMESTAMP(3),
ADD COLUMN     "metadata" JSONB,
ADD COLUMN     "nextBillingAt" TIMESTAMP(3),
ADD COLUMN     "overrideLimits" JSONB,
ADD COLUMN     "promotionalAccessReason" TEXT,
ADD COLUMN     "provider" TEXT NOT NULL DEFAULT 'NONE',
ADD COLUMN     "providerCustomerId" TEXT,
ADD COLUMN     "providerStatus" TEXT,
ADD COLUMN     "providerSubscriptionId" TEXT,
ADD COLUMN     "trialEnd" TIMESTAMP(3),
ADD COLUMN     "trialStart" TIMESTAMP(3),
ALTER COLUMN "status" SET DEFAULT 'TRIALING';

-- AlterTable
-- CreateTable
CREATE TABLE "saas_invoices" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "subscriptionId" UUID NOT NULL,
    "subscriptionPlanId" UUID NOT NULL,
    "invoiceNumber" TEXT NOT NULL,
    "status" "SaaSInvoiceStatus" NOT NULL DEFAULT 'DRAFT',
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "subtotalPaise" INTEGER NOT NULL,
    "taxPaise" INTEGER NOT NULL DEFAULT 0,
    "totalPaise" INTEGER NOT NULL,
    "periodStart" TIMESTAMP(3) NOT NULL,
    "periodEnd" TIMESTAMP(3) NOT NULL,
    "dueAt" TIMESTAMP(3),
    "paidAt" TIMESTAMP(3),
    "provider" TEXT NOT NULL DEFAULT 'NONE',
    "providerInvoiceId" TEXT,
    "providerPaymentId" TEXT,
    "pdfUrl" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "saas_invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "saas_payments" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "subscriptionId" UUID NOT NULL,
    "invoiceId" UUID,
    "provider" TEXT NOT NULL,
    "providerPaymentId" TEXT,
    "providerEventId" TEXT,
    "amountPaise" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "status" TEXT NOT NULL,
    "method" TEXT,
    "failureCode" TEXT,
    "failureReason" TEXT,
    "paidAt" TIMESTAMP(3),
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "saas_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "coupons" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "discountType" "CouponDiscountType" NOT NULL,
    "discountValuePaise" INTEGER,
    "discountPct" DECIMAL(5,2),
    "appliesTo" "CouponAppliesTo" NOT NULL DEFAULT 'FIRST_CYCLE',
    "allowedPlanIds" JSONB NOT NULL DEFAULT '[]',
    "allowedOrgIds" JSONB NOT NULL DEFAULT '[]',
    "maxRedemptions" INTEGER,
    "perOrgLimit" INTEGER NOT NULL DEFAULT 1,
    "startsAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "coupons_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "coupon_redemptions" (
    "id" UUID NOT NULL,
    "couponId" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "subscriptionId" UUID,
    "amountSavedPaise" INTEGER NOT NULL,
    "redeemedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "coupon_redemptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_prospects" (
    "id" UUID NOT NULL,
    "gymName" TEXT NOT NULL,
    "location" TEXT,
    "ownerName" TEXT,
    "ownerEmail" TEXT,
    "ownerPhone" TEXT,
    "leadSource" TEXT,
    "websiteAvailable" BOOLEAN NOT NULL DEFAULT false,
    "currentSoftware" TEXT,
    "businessSize" TEXT,
    "estimatedMemberCount" INTEGER,
    "status" "SalesProspectStatus" NOT NULL DEFAULT 'NEW',
    "followUpAt" TIMESTAMP(3),
    "demoScheduledAt" TIMESTAMP(3),
    "notes" TEXT,
    "convertedOrganizationId" UUID,
    "createdByUserId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sales_prospects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_activities" (
    "id" UUID NOT NULL,
    "prospectId" UUID NOT NULL,
    "actorUserId" UUID,
    "action" TEXT NOT NULL,
    "details" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sales_activities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "saas_usage_logs" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "featureCode" TEXT NOT NULL,
    "usageCount" INTEGER NOT NULL DEFAULT 1,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "saas_usage_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subscription_webhook_events" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "payloadHash" TEXT NOT NULL,
    "processedAt" TIMESTAMP(3),
    "result" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "subscription_webhook_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "saas_invoices_invoiceNumber_key" ON "saas_invoices"("invoiceNumber");

-- CreateIndex
CREATE INDEX "saas_invoices_organizationId_createdAt_idx" ON "saas_invoices"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "saas_invoices_providerInvoiceId_idx" ON "saas_invoices"("providerInvoiceId");

-- CreateIndex
CREATE INDEX "saas_payments_organizationId_createdAt_idx" ON "saas_payments"("organizationId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "saas_payments_provider_providerEventId_key" ON "saas_payments"("provider", "providerEventId");

-- CreateIndex
CREATE UNIQUE INDEX "saas_payments_provider_providerPaymentId_key" ON "saas_payments"("provider", "providerPaymentId");

-- CreateIndex
CREATE UNIQUE INDEX "coupons_code_key" ON "coupons"("code");

-- CreateIndex
CREATE INDEX "coupon_redemptions_organizationId_idx" ON "coupon_redemptions"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "coupon_redemptions_couponId_organizationId_key" ON "coupon_redemptions"("couponId", "organizationId");

-- CreateIndex
CREATE INDEX "sales_prospects_status_createdAt_idx" ON "sales_prospects"("status", "createdAt");

-- CreateIndex
CREATE INDEX "sales_activities_prospectId_createdAt_idx" ON "sales_activities"("prospectId", "createdAt");

-- CreateIndex
CREATE INDEX "saas_usage_logs_organizationId_featureCode_createdAt_idx" ON "saas_usage_logs"("organizationId", "featureCode", "createdAt");

-- CreateIndex
CREATE INDEX "subscription_webhook_events_provider_eventType_createdAt_idx" ON "subscription_webhook_events"("provider", "eventType", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "subscription_webhook_events_provider_eventId_key" ON "subscription_webhook_events"("provider", "eventId");

-- CreateIndex
CREATE INDEX "organization_subscriptions_trialEnd_idx" ON "organization_subscriptions"("trialEnd");

-- CreateIndex
CREATE INDEX "organization_subscriptions_nextBillingAt_idx" ON "organization_subscriptions"("nextBillingAt");

-- CreateIndex
CREATE UNIQUE INDEX "organization_subscriptions_organizationId_providerSubscript_key" ON "organization_subscriptions"("organizationId", "providerSubscriptionId");

-- AddForeignKey
ALTER TABLE "saas_invoices" ADD CONSTRAINT "saas_invoices_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saas_invoices" ADD CONSTRAINT "saas_invoices_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "organization_subscriptions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saas_invoices" ADD CONSTRAINT "saas_invoices_subscriptionPlanId_fkey" FOREIGN KEY ("subscriptionPlanId") REFERENCES "subscription_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saas_payments" ADD CONSTRAINT "saas_payments_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saas_payments" ADD CONSTRAINT "saas_payments_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "organization_subscriptions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saas_payments" ADD CONSTRAINT "saas_payments_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "saas_invoices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coupon_redemptions" ADD CONSTRAINT "coupon_redemptions_couponId_fkey" FOREIGN KEY ("couponId") REFERENCES "coupons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coupon_redemptions" ADD CONSTRAINT "coupon_redemptions_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_activities" ADD CONSTRAINT "sales_activities_prospectId_fkey" FOREIGN KEY ("prospectId") REFERENCES "sales_prospects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saas_usage_logs" ADD CONSTRAINT "saas_usage_logs_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

UPDATE "subscription_plans"
SET "entitlements" = '{"crm":true,"whatsappAutomation":true,"staffManagement":true,"workoutDiet":true,"aiAssistant":true,"predictiveInsights":true,"advancedAnalytics":true,"multiBranch":true,"advancedAutomation":true,"dataExport":true}'::jsonb
WHERE "code" = 'ENTERPRISE' AND "entitlements" = '{}'::jsonb;

UPDATE "organization_subscriptions"
SET "nextBillingAt" = "currentPeriodEnd"
WHERE "status" = 'ACTIVE' AND "nextBillingAt" IS NULL;
