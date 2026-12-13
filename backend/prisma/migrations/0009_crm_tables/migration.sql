-- AlterTable
ALTER TABLE "follow_ups" ADD COLUMN     "assignedStaffUserId" UUID,
ADD COLUMN     "branchId" UUID,
ADD COLUMN     "cancelReason" TEXT,
ADD COLUMN     "cancelledAt" TIMESTAMP(3),
ADD COLUMN     "completedAt" TIMESTAMP(3),
ADD COLUMN     "completedByUserId" UUID,
ADD COLUMN     "createdByUserId" UUID,
ADD COLUMN     "outcome" TEXT;

-- AlterTable
ALTER TABLE "leads" ADD COLUMN     "archivedAt" TIMESTAMP(3),
ADD COLUMN     "archivedByUserId" UUID,
ADD COLUMN     "assignedStaffUserId" UUID,
ADD COLUMN     "convertedAt" TIMESTAMP(3),
ADD COLUMN     "convertedByUserId" UUID,
ADD COLUMN     "createdByUserId" UUID,
ADD COLUMN     "dateOfBirth" TIMESTAMP(3),
ADD COLUMN     "interestedPlanId" UUID,
ADD COLUMN     "isArchived" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "leadNumber" TEXT,
ADD COLUMN     "lostReason" TEXT,
ADD COLUMN     "priority" "LeadPriority" NOT NULL DEFAULT 'MEDIUM',
ADD COLUMN     "score" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "scoreCategory" "LeadScoreCategory" NOT NULL DEFAULT 'COLD',
ADD COLUMN     "scoreReasons" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "scoreUpdatedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "lead_assignments" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "leadId" UUID NOT NULL,
    "previousStaffUserId" UUID,
    "newStaffUserId" UUID NOT NULL,
    "assignedByUserId" UUID,
    "reason" TEXT,
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lead_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lead_activities" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "leadId" UUID NOT NULL,
    "actorUserId" UUID,
    "type" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lead_activities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lead_trials" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "leadId" UUID NOT NULL,
    "trainerId" UUID,
    "trialDate" TIMESTAMP(3) NOT NULL,
    "startTime" TIMESTAMP(3) NOT NULL,
    "endTime" TIMESTAMP(3) NOT NULL,
    "durationMinutes" INTEGER NOT NULL DEFAULT 45,
    "workoutCategory" TEXT,
    "trialType" "TrialType" NOT NULL DEFAULT 'FREE',
    "feeInr" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "status" "TrialStatus" NOT NULL DEFAULT 'SCHEDULED',
    "notes" TEXT,
    "outcome" TEXT,
    "completedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "createdByUserId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "lead_trials_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lead_score_history" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "leadId" UUID NOT NULL,
    "score" INTEGER NOT NULL,
    "category" "LeadScoreCategory" NOT NULL,
    "reasons" JSONB NOT NULL DEFAULT '[]',
    "triggerEvent" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lead_score_history_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "lead_assignments_organizationId_leadId_assignedAt_idx" ON "lead_assignments"("organizationId", "leadId", "assignedAt");

-- CreateIndex
CREATE INDEX "lead_assignments_organizationId_newStaffUserId_idx" ON "lead_assignments"("organizationId", "newStaffUserId");

-- CreateIndex
CREATE INDEX "lead_activities_organizationId_leadId_createdAt_idx" ON "lead_activities"("organizationId", "leadId", "createdAt");

-- CreateIndex
CREATE INDEX "lead_trials_organizationId_branchId_startTime_endTime_idx" ON "lead_trials"("organizationId", "branchId", "startTime", "endTime");

-- CreateIndex
CREATE INDEX "lead_trials_organizationId_trainerId_startTime_endTime_idx" ON "lead_trials"("organizationId", "trainerId", "startTime", "endTime");

-- CreateIndex
CREATE INDEX "lead_trials_organizationId_leadId_idx" ON "lead_trials"("organizationId", "leadId");

-- CreateIndex
CREATE INDEX "lead_score_history_organizationId_leadId_createdAt_idx" ON "lead_score_history"("organizationId", "leadId", "createdAt");

-- CreateIndex
CREATE INDEX "follow_ups_organizationId_leadId_idx" ON "follow_ups"("organizationId", "leadId");

-- CreateIndex
CREATE INDEX "leads_organizationId_assignedStaffUserId_idx" ON "leads"("organizationId", "assignedStaffUserId");

-- CreateIndex
CREATE INDEX "leads_organizationId_email_idx" ON "leads"("organizationId", "email");

-- CreateIndex
CREATE UNIQUE INDEX "leads_organizationId_leadNumber_key" ON "leads"("organizationId", "leadNumber");

-- AddForeignKey
ALTER TABLE "leads" ADD CONSTRAINT "leads_interestedPlanId_fkey" FOREIGN KEY ("interestedPlanId") REFERENCES "membership_plans"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leads" ADD CONSTRAINT "leads_assignedStaffUserId_fkey" FOREIGN KEY ("assignedStaffUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lead_assignments" ADD CONSTRAINT "lead_assignments_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lead_assignments" ADD CONSTRAINT "lead_assignments_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "leads"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lead_assignments" ADD CONSTRAINT "lead_assignments_previousStaffUserId_fkey" FOREIGN KEY ("previousStaffUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lead_assignments" ADD CONSTRAINT "lead_assignments_newStaffUserId_fkey" FOREIGN KEY ("newStaffUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lead_assignments" ADD CONSTRAINT "lead_assignments_assignedByUserId_fkey" FOREIGN KEY ("assignedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "follow_ups" ADD CONSTRAINT "follow_ups_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "follow_ups" ADD CONSTRAINT "follow_ups_assignedStaffUserId_fkey" FOREIGN KEY ("assignedStaffUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lead_activities" ADD CONSTRAINT "lead_activities_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lead_activities" ADD CONSTRAINT "lead_activities_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "leads"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lead_activities" ADD CONSTRAINT "lead_activities_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lead_trials" ADD CONSTRAINT "lead_trials_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lead_trials" ADD CONSTRAINT "lead_trials_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lead_trials" ADD CONSTRAINT "lead_trials_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "leads"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lead_trials" ADD CONSTRAINT "lead_trials_trainerId_fkey" FOREIGN KEY ("trainerId") REFERENCES "trainers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lead_score_history" ADD CONSTRAINT "lead_score_history_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lead_score_history" ADD CONSTRAINT "lead_score_history_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "leads"("id") ON DELETE CASCADE ON UPDATE CASCADE;

