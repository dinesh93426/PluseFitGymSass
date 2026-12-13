CREATE TYPE "PlatformAdminRole" AS ENUM (
    'SUPER_ADMIN',
    'OPERATIONS_ADMIN',
    'BILLING_ADMIN',
    'SUPPORT_ADMIN',
    'VIEWER'
);

CREATE TYPE "CreditTransactionType" AS ENUM (
    'ADMIN_ADD',
    'ADMIN_DEDUCT',
    'PROMOTIONAL',
    'SUBSCRIPTION_ALLOCATION',
    'RESERVED',
    'CONSUME',
    'RELEASED',
    'EXPIRED',
    'REVERSAL'
);

CREATE TYPE "CreditReservationStatus" AS ENUM ('RESERVED', 'CONSUMED', 'RELEASED');

ALTER TABLE "users" ALTER COLUMN "organizationId" DROP NOT NULL;
ALTER TABLE "subscription_plans"
    ADD COLUMN "creditsIncluded" INTEGER NOT NULL DEFAULT 0,
    ADD CONSTRAINT "subscription_plans_credits_included_check" CHECK ("creditsIncluded" >= 0);

CREATE TABLE "platform_admin_grants" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "role" "PlatformAdminRole" NOT NULL,
    "mustChangePassword" BOOLEAN NOT NULL DEFAULT false,
    "grantedByUserId" UUID,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "platform_admin_grants_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "platform_admin_sessions" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "refreshTokenHash" TEXT NOT NULL,
    "familyId" UUID NOT NULL,
    "userAgent" TEXT,
    "ipAddress" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "replacedBySessionId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "platform_admin_sessions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "platform_audit_logs" (
    "id" UUID NOT NULL,
    "actorUserId" UUID,
    "action" TEXT NOT NULL,
    "targetType" TEXT NOT NULL,
    "targetId" TEXT,
    "metadata" JSONB,
    "ipAddress" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "platform_audit_logs_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "organization_credit_accounts" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "balance" INTEGER NOT NULL DEFAULT 0,
    "totalAllocated" INTEGER NOT NULL DEFAULT 0,
    "totalConsumed" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "organization_credit_accounts_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "organization_credit_accounts_balance_check" CHECK ("balance" >= 0),
    CONSTRAINT "organization_credit_accounts_allocated_check" CHECK ("totalAllocated" >= 0),
    CONSTRAINT "organization_credit_accounts_consumed_check" CHECK ("totalConsumed" >= 0)
);

CREATE TABLE "credit_transactions" (
    "id" UUID NOT NULL,
    "creditAccountId" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "actorUserId" UUID,
    "type" "CreditTransactionType" NOT NULL,
    "amount" INTEGER NOT NULL,
    "previousBalance" INTEGER NOT NULL,
    "newBalance" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "credit_transactions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "credit_transactions_amount_check" CHECK ("amount" > 0),
    CONSTRAINT "credit_transactions_previous_balance_check" CHECK ("previousBalance" >= 0),
    CONSTRAINT "credit_transactions_new_balance_check" CHECK ("newBalance" >= 0)
);

CREATE TABLE "credit_lots" (
    "id" UUID NOT NULL,
    "creditAccountId" UUID NOT NULL,
    "sourceTransactionId" UUID NOT NULL,
    "amount" INTEGER NOT NULL,
    "remaining" INTEGER NOT NULL,
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "credit_lots_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "credit_lots_amount_check" CHECK ("amount" > 0),
    CONSTRAINT "credit_lots_remaining_check" CHECK ("remaining" >= 0 AND "remaining" <= "amount")
);

CREATE TABLE "credit_reservations" (
    "id" UUID NOT NULL,
    "creditAccountId" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "featureCode" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "status" "CreditReservationStatus" NOT NULL DEFAULT 'RESERVED',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "credit_reservations_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "credit_reservations_amount_check" CHECK ("amount" > 0)
);

CREATE TABLE "credit_reservation_allocations" (
    "id" UUID NOT NULL,
    "reservationId" UUID NOT NULL,
    "creditLotId" UUID NOT NULL,
    "amount" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "credit_reservation_allocations_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "credit_reservation_allocations_amount_check" CHECK ("amount" > 0)
);

CREATE TABLE "credit_usage_rules" (
    "id" UUID NOT NULL,
    "featureCode" TEXT NOT NULL,
    "creditUnitsPerUse" INTEGER NOT NULL DEFAULT 0,
    "unitLabel" TEXT NOT NULL DEFAULT 'use',
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "updatedByUserId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "credit_usage_rules_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "credit_usage_rules_units_check" CHECK ("creditUnitsPerUse" >= 0)
);

CREATE UNIQUE INDEX "platform_admin_grants_userId_key" ON "platform_admin_grants"("userId");
CREATE INDEX "platform_admin_grants_role_revokedAt_idx" ON "platform_admin_grants"("role", "revokedAt");
CREATE UNIQUE INDEX "platform_admin_sessions_refreshTokenHash_key" ON "platform_admin_sessions"("refreshTokenHash");
CREATE INDEX "platform_admin_sessions_userId_revokedAt_idx" ON "platform_admin_sessions"("userId", "revokedAt");
CREATE INDEX "platform_admin_sessions_familyId_idx" ON "platform_admin_sessions"("familyId");
CREATE INDEX "platform_audit_logs_createdAt_idx" ON "platform_audit_logs"("createdAt");
CREATE INDEX "platform_audit_logs_actorUserId_createdAt_idx" ON "platform_audit_logs"("actorUserId", "createdAt");
CREATE UNIQUE INDEX "organization_credit_accounts_organizationId_key" ON "organization_credit_accounts"("organizationId");
CREATE UNIQUE INDEX "credit_transactions_organizationId_idempotencyKey_key" ON "credit_transactions"("organizationId", "idempotencyKey");
CREATE INDEX "credit_transactions_organizationId_createdAt_idx" ON "credit_transactions"("organizationId", "createdAt");
CREATE INDEX "credit_transactions_creditAccountId_createdAt_idx" ON "credit_transactions"("creditAccountId", "createdAt");
CREATE UNIQUE INDEX "credit_lots_sourceTransactionId_key" ON "credit_lots"("sourceTransactionId");
CREATE INDEX "credit_lots_creditAccountId_expiresAt_createdAt_idx" ON "credit_lots"("creditAccountId", "expiresAt", "createdAt");
CREATE UNIQUE INDEX "credit_reservations_organizationId_idempotencyKey_key" ON "credit_reservations"("organizationId", "idempotencyKey");
CREATE INDEX "credit_reservations_status_expiresAt_idx" ON "credit_reservations"("status", "expiresAt");
CREATE UNIQUE INDEX "credit_reservation_allocations_reservationId_creditLotId_key" ON "credit_reservation_allocations"("reservationId", "creditLotId");
CREATE UNIQUE INDEX "credit_usage_rules_featureCode_key" ON "credit_usage_rules"("featureCode");

ALTER TABLE "platform_admin_grants"
    ADD CONSTRAINT "platform_admin_grants_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    ADD CONSTRAINT "platform_admin_grants_grantedByUserId_fkey"
    FOREIGN KEY ("grantedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "platform_admin_sessions"
    ADD CONSTRAINT "platform_admin_sessions_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "platform_audit_logs"
    ADD CONSTRAINT "platform_audit_logs_actorUserId_fkey"
    FOREIGN KEY ("actorUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "organization_credit_accounts"
    ADD CONSTRAINT "organization_credit_accounts_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "credit_transactions"
    ADD CONSTRAINT "credit_transactions_creditAccountId_fkey"
    FOREIGN KEY ("creditAccountId") REFERENCES "organization_credit_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    ADD CONSTRAINT "credit_transactions_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    ADD CONSTRAINT "credit_transactions_actorUserId_fkey"
    FOREIGN KEY ("actorUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "credit_lots"
    ADD CONSTRAINT "credit_lots_creditAccountId_fkey"
    FOREIGN KEY ("creditAccountId") REFERENCES "organization_credit_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    ADD CONSTRAINT "credit_lots_sourceTransactionId_fkey"
    FOREIGN KEY ("sourceTransactionId") REFERENCES "credit_transactions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "credit_reservations"
    ADD CONSTRAINT "credit_reservations_creditAccountId_fkey"
    FOREIGN KEY ("creditAccountId") REFERENCES "organization_credit_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    ADD CONSTRAINT "credit_reservations_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "credit_reservation_allocations"
    ADD CONSTRAINT "credit_reservation_allocations_reservationId_fkey"
    FOREIGN KEY ("reservationId") REFERENCES "credit_reservations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    ADD CONSTRAINT "credit_reservation_allocations_creditLotId_fkey"
    FOREIGN KEY ("creditLotId") REFERENCES "credit_lots"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "credit_usage_rules"
    ADD CONSTRAINT "credit_usage_rules_updatedByUserId_fkey"
    FOREIGN KEY ("updatedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
