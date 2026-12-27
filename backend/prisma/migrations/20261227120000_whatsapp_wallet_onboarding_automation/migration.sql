-- CreateEnum
CREATE TYPE "WhatsAppOnboardingMode" AS ENUM ('NEW_NUMBER', 'EXISTING_NUMBER', 'COEXISTENCE');

-- CreateEnum
CREATE TYPE "WhatsAppWalletTransactionType" AS ENUM ('TOPUP', 'DEDUCTION', 'ADMIN_DEDUCT', 'REFUND', 'ADJUSTMENT', 'RECONCILIATION');

-- CreateEnum
CREATE TYPE "WhatsAppReconciliationStatus" AS ENUM ('PENDING', 'MATCHED', 'REFUNDED', 'FAILED');

-- AlterTable
ALTER TABLE "whatsapp_connections"
  ADD COLUMN "onboardingMode" "WhatsAppOnboardingMode" NOT NULL DEFAULT 'NEW_NUMBER',
  ADD COLUMN "coexistenceEnabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "businessId" TEXT,
  ADD COLUMN "phoneVerified" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "verifiedAt" TIMESTAMP(3),
  ADD COLUMN "messagingPaused" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "pauseReason" TEXT,
  ADD COLUMN "pausedByAdminId" UUID,
  ADD COLUMN "pausedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "whatsapp_messages"
  ADD COLUMN "creditsCharged" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "metaEstimatedCostInr" DECIMAL(10,4) NOT NULL DEFAULT 0,
  ADD COLUMN "metaActualCostInr" DECIMAL(10,4),
  ADD COLUMN "metaPricingCategory" TEXT,
  ADD COLUMN "metaPricingModel" TEXT,
  ADD COLUMN "metaBillable" BOOLEAN,
  ADD COLUMN "reconciledAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "whatsapp_wallets" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "balanceCredits" INTEGER NOT NULL DEFAULT 0,
    "totalCredited" INTEGER NOT NULL DEFAULT 0,
    "totalDebited" INTEGER NOT NULL DEFAULT 0,
    "totalMetaSpendInr" DECIMAL(12,4) NOT NULL DEFAULT 0,
    "utilityCostCredits" INTEGER NOT NULL DEFAULT 1,
    "marketingCostCredits" INTEGER NOT NULL DEFAULT 2,
    "authCostCredits" INTEGER NOT NULL DEFAULT 1,
    "lowBalanceThreshold" INTEGER NOT NULL DEFAULT 25,
    "autoPaused" BOOLEAN NOT NULL DEFAULT false,
    "adminSuspended" BOOLEAN NOT NULL DEFAULT false,
    "pauseReason" TEXT,
    "suspendedByAdminId" UUID,
    "suspendedAt" TIMESTAMP(3),
    "lowBalanceNotifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "whatsapp_wallets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "whatsapp_wallet_transactions" (
    "id" UUID NOT NULL,
    "walletId" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "whatsappMessageId" UUID,
    "actorAdminId" UUID,
    "type" "WhatsAppWalletTransactionType" NOT NULL,
    "amountCredits" INTEGER NOT NULL,
    "previousBalance" INTEGER NOT NULL,
    "newBalance" INTEGER NOT NULL,
    "metaCostInr" DECIMAL(10,4),
    "reason" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "metadataJson" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "whatsapp_wallet_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "whatsapp_usage_ledger" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "walletId" UUID NOT NULL,
    "whatsappMessageId" UUID NOT NULL,
    "wabaId" TEXT,
    "phoneNumberId" TEXT,
    "metaMessageId" TEXT,
    "category" TEXT NOT NULL DEFAULT 'UTILITY',
    "creditsCharged" INTEGER NOT NULL DEFAULT 0,
    "metaPricingModel" TEXT,
    "metaPricingCategory" TEXT,
    "metaEstimatedCostInr" DECIMAL(10,4) NOT NULL DEFAULT 0,
    "metaActualCostInr" DECIMAL(10,4),
    "billable" BOOLEAN,
    "deliveryStatus" "WhatsAppMessageStatus" NOT NULL DEFAULT 'QUEUED',
    "reconciliationStatus" "WhatsAppReconciliationStatus" NOT NULL DEFAULT 'PENDING',
    "reconciledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "whatsapp_usage_ledger_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "whatsapp_wallets_organizationId_key" ON "whatsapp_wallets"("organizationId");

-- CreateIndex
CREATE INDEX "whatsapp_wallets_autoPaused_adminSuspended_idx" ON "whatsapp_wallets"("autoPaused", "adminSuspended");

-- CreateIndex
CREATE INDEX "whatsapp_wallet_transactions_organizationId_createdAt_idx" ON "whatsapp_wallet_transactions"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "whatsapp_wallet_transactions_walletId_createdAt_idx" ON "whatsapp_wallet_transactions"("walletId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "whatsapp_wallet_transactions_organizationId_idempotencyKey_key" ON "whatsapp_wallet_transactions"("organizationId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "whatsapp_usage_ledger_whatsappMessageId_key" ON "whatsapp_usage_ledger"("whatsappMessageId");

-- CreateIndex
CREATE INDEX "whatsapp_usage_ledger_organizationId_createdAt_idx" ON "whatsapp_usage_ledger"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "whatsapp_usage_ledger_reconciliationStatus_idx" ON "whatsapp_usage_ledger"("reconciliationStatus");

-- AddForeignKey
ALTER TABLE "whatsapp_wallets" ADD CONSTRAINT "whatsapp_wallets_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "whatsapp_wallet_transactions" ADD CONSTRAINT "whatsapp_wallet_transactions_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES "whatsapp_wallets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "whatsapp_wallet_transactions" ADD CONSTRAINT "whatsapp_wallet_transactions_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "whatsapp_wallet_transactions" ADD CONSTRAINT "whatsapp_wallet_transactions_whatsappMessageId_fkey" FOREIGN KEY ("whatsappMessageId") REFERENCES "whatsapp_messages"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "whatsapp_usage_ledger" ADD CONSTRAINT "whatsapp_usage_ledger_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "whatsapp_usage_ledger" ADD CONSTRAINT "whatsapp_usage_ledger_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES "whatsapp_wallets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "whatsapp_usage_ledger" ADD CONSTRAINT "whatsapp_usage_ledger_whatsappMessageId_fkey" FOREIGN KEY ("whatsappMessageId") REFERENCES "whatsapp_messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;
