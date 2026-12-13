-- CreateEnum
CREATE TYPE "PlanDurationUnit" AS ENUM ('DAYS', 'MONTHS', 'YEARS');

-- CreateEnum
CREATE TYPE "FreezeStatus" AS ENUM ('ACTIVE', 'RESUMED', 'COMPLETED');

-- CreateEnum
CREATE TYPE "MemberNoteCategory" AS ENUM ('INTERNAL', 'FOLLOW_UP', 'MEMBERSHIP', 'MEDICAL');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "MemberStatus" ADD VALUE 'INACTIVE';
ALTER TYPE "MemberStatus" ADD VALUE 'ARCHIVED';

-- AlterEnum
ALTER TYPE "MembershipStatus" ADD VALUE 'PENDING_PAYMENT';

-- DropIndex
DROP INDEX "members_organizationId_email_key";

-- DropIndex
DROP INDEX "members_organizationId_phone_key";

-- AlterTable
ALTER TABLE "members" ADD COLUMN     "avatarUrl" TEXT,
ADD COLUMN     "country" TEXT DEFAULT 'India',
ADD COLUMN     "emergencyContactName" TEXT,
ADD COLUMN     "emergencyContactPhone" TEXT,
ADD COLUMN     "emergencyContactRelation" TEXT,
ADD COLUMN     "firstName" TEXT,
ADD COLUMN     "lastName" TEXT,
ADD COLUMN     "postalCode" TEXT,
ADD COLUMN     "state" TEXT,
ADD COLUMN     "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
ALTER COLUMN "email" DROP NOT NULL;

-- AlterTable
ALTER TABLE "membership_plans" ADD COLUMN     "allowedBranchIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "defaultDiscountInr" DECIMAL(10,2) NOT NULL DEFAULT 0,
ADD COLUMN     "durationUnit" "PlanDurationUnit" NOT NULL DEFAULT 'MONTHS',
ADD COLUMN     "durationValue" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "finalPriceInr" DECIMAL(10,2) NOT NULL DEFAULT 0,
ADD COLUMN     "freezeAvailable" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "maxAttendancePerDay" INTEGER,
ADD COLUMN     "transferAvailable" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "memberships" ADD COLUMN     "basePriceInr" DECIMAL(10,2) NOT NULL DEFAULT 0,
ADD COLUMN     "createdByUserId" UUID,
ADD COLUMN     "idempotencyKey" TEXT,
ADD COLUMN     "notes" TEXT,
ADD COLUMN     "paymentReference" TEXT,
ADD COLUMN     "paymentStatus" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
ADD COLUMN     "registrationFeeInr" DECIMAL(10,2) NOT NULL DEFAULT 0,
ADD COLUMN     "renewedFromId" UUID,
ADD COLUMN     "taxAmountInr" DECIMAL(10,2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "organizations" ADD COLUMN     "allowPendingPaymentActivation" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "enforceUniqueMemberEmail" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "enforceUniqueMemberPhone" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "timezone" TEXT NOT NULL DEFAULT 'Asia/Kolkata';

-- CreateTable
CREATE TABLE "membership_freezes" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "membershipId" UUID NOT NULL,
    "memberId" UUID NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "freezeDays" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "previousEndDate" TIMESTAMP(3) NOT NULL,
    "revisedEndDate" TIMESTAMP(3) NOT NULL,
    "status" "FreezeStatus" NOT NULL DEFAULT 'ACTIVE',
    "resumedAt" TIMESTAMP(3),
    "resumedByUserId" UUID,
    "createdByUserId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "membership_freezes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "membership_transfers" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "membershipId" UUID NOT NULL,
    "memberId" UUID NOT NULL,
    "fromBranchId" UUID NOT NULL,
    "toBranchId" UUID NOT NULL,
    "transferDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reason" TEXT NOT NULL,
    "initiatedByUserId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "membership_transfers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "member_notes" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "memberId" UUID NOT NULL,
    "category" "MemberNoteCategory" NOT NULL DEFAULT 'INTERNAL',
    "title" TEXT,
    "content" TEXT NOT NULL,
    "createdByUserId" UUID,
    "updatedByUserId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "member_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "member_activities" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "memberId" UUID NOT NULL,
    "actorUserId" UUID,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "member_activities_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "membership_freezes_organizationId_membershipId_idx" ON "membership_freezes"("organizationId", "membershipId");

-- CreateIndex
CREATE INDEX "membership_freezes_organizationId_memberId_idx" ON "membership_freezes"("organizationId", "memberId");

-- CreateIndex
CREATE INDEX "membership_transfers_organizationId_membershipId_idx" ON "membership_transfers"("organizationId", "membershipId");

-- CreateIndex
CREATE INDEX "membership_transfers_organizationId_memberId_idx" ON "membership_transfers"("organizationId", "memberId");

-- CreateIndex
CREATE INDEX "member_notes_organizationId_memberId_createdAt_idx" ON "member_notes"("organizationId", "memberId", "createdAt");

-- CreateIndex
CREATE INDEX "member_activities_organizationId_memberId_createdAt_idx" ON "member_activities"("organizationId", "memberId", "createdAt");

-- CreateIndex
CREATE INDEX "members_organizationId_phone_idx" ON "members"("organizationId", "phone");

-- CreateIndex
CREATE INDEX "members_organizationId_email_idx" ON "members"("organizationId", "email");

-- CreateIndex
CREATE INDEX "memberships_organizationId_branchId_status_idx" ON "memberships"("organizationId", "branchId", "status");

-- CreateIndex
CREATE INDEX "memberships_renewedFromId_idx" ON "memberships"("renewedFromId");

-- CreateIndex
CREATE UNIQUE INDEX "memberships_organizationId_idempotencyKey_key" ON "memberships"("organizationId", "idempotencyKey");

-- AddForeignKey
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_renewedFromId_fkey" FOREIGN KEY ("renewedFromId") REFERENCES "memberships"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "membership_freezes" ADD CONSTRAINT "membership_freezes_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "membership_freezes" ADD CONSTRAINT "membership_freezes_membershipId_fkey" FOREIGN KEY ("membershipId") REFERENCES "memberships"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "membership_freezes" ADD CONSTRAINT "membership_freezes_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "membership_transfers" ADD CONSTRAINT "membership_transfers_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "membership_transfers" ADD CONSTRAINT "membership_transfers_membershipId_fkey" FOREIGN KEY ("membershipId") REFERENCES "memberships"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "membership_transfers" ADD CONSTRAINT "membership_transfers_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "membership_transfers" ADD CONSTRAINT "membership_transfers_fromBranchId_fkey" FOREIGN KEY ("fromBranchId") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "membership_transfers" ADD CONSTRAINT "membership_transfers_toBranchId_fkey" FOREIGN KEY ("toBranchId") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "membership_transfers" ADD CONSTRAINT "membership_transfers_initiatedByUserId_fkey" FOREIGN KEY ("initiatedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member_notes" ADD CONSTRAINT "member_notes_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member_notes" ADD CONSTRAINT "member_notes_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member_notes" ADD CONSTRAINT "member_notes_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "members"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member_notes" ADD CONSTRAINT "member_notes_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member_activities" ADD CONSTRAINT "member_activities_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member_activities" ADD CONSTRAINT "member_activities_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member_activities" ADD CONSTRAINT "member_activities_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "members"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member_activities" ADD CONSTRAINT "member_activities_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

