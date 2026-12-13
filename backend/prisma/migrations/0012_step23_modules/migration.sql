-- CreateEnum
CREATE TYPE "EmploymentStatus" AS ENUM ('ACTIVE', 'ON_LEAVE', 'PROBATION', 'SUSPENDED', 'RESIGNED', 'TERMINATED', 'INACTIVE');

-- CreateEnum
CREATE TYPE "TrainerStatus" AS ENUM ('ACTIVE', 'ON_LEAVE', 'INACTIVE');

-- CreateEnum
CREATE TYPE "AssignmentStatus" AS ENUM ('ACTIVE', 'COMPLETED', 'REPLACED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ClassAttendanceStatus" AS ENUM ('PRESENT', 'ABSENT', 'LATE', 'EXCUSED');

-- DropIndex
DROP INDEX "diet_plans_organizationId_idx";

-- DropIndex
DROP INDEX "workout_plans_organizationId_idx";

-- AlterTable
ALTER TABLE "class_bookings" ADD COLUMN     "bookedByUserId" UUID,
ADD COLUMN     "cancelReason" TEXT,
ADD COLUMN     "cancelledAt" TIMESTAMP(3),
ADD COLUMN     "checkedInAt" TIMESTAMP(3),
ADD COLUMN     "promotedFromWaitlistAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "class_sessions" ADD COLUMN     "bookingDeadline" TIMESTAMP(3),
ADD COLUMN     "cancellationReason" TEXT,
ADD COLUMN     "cancelledAt" TIMESTAMP(3),
ADD COLUMN     "capacity" INTEGER,
ADD COLUMN     "sessionDate" TIMESTAMP(3),
ADD COLUMN     "waitlistCapacity" INTEGER;

-- AlterTable
ALTER TABLE "classes" ADD COLUMN     "allowAllActiveMemberships" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "classType" TEXT,
ADD COLUMN     "requiredMembershipPlanIds" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "diet_plans" ADD COLUMN     "disclaimer" TEXT NOT NULL DEFAULT 'General fitness nutrition guidance only; not a medical prescription.',
ADD COLUMN     "endDate" TIMESTAMP(3),
ADD COLUMN     "instructions" TEXT,
ADD COLUMN     "isTemplate" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "startDate" TIMESTAMP(3),
ADD COLUMN     "trainerId" UUID;

-- AlterTable
ALTER TABLE "fitness_assessments" ADD COLUMN     "bmi" DECIMAL(5,2),
ADD COLUMN     "chestCm" DECIMAL(5,2),
ADD COLUMN     "heightCm" DECIMAL(5,2),
ADD COLUMN     "hipCm" DECIMAL(5,2),
ADD COLUMN     "isSensitive" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "measurementsJson" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN     "muscleMassKg" DECIMAL(5,2),
ADD COLUMN     "recordedByUserId" UUID,
ADD COLUMN     "restingHeartRate" INTEGER,
ADD COLUMN     "trainerNotes" TEXT;

-- AlterTable
ALTER TABLE "staff" ADD COLUMN     "address" TEXT,
ADD COLUMN     "branchIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "deactivatedAt" TIMESTAMP(3),
ADD COLUMN     "deactivationReason" TEXT,
ADD COLUMN     "emergencyContactName" TEXT,
ADD COLUMN     "emergencyContactPhone" TEXT,
ADD COLUMN     "emergencyContactRelation" TEXT,
ADD COLUMN     "employmentStatus" "EmploymentStatus" NOT NULL DEFAULT 'ACTIVE',
ADD COLUMN     "notes" TEXT,
ADD COLUMN     "profileImageUrl" TEXT,
ADD COLUMN     "salaryNotes" TEXT,
ADD COLUMN     "userId" UUID;

-- AlterTable
ALTER TABLE "trainers" ADD COLUMN     "availableBranchIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "certifications" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "maxActiveMembers" INTEGER NOT NULL DEFAULT 30,
ADD COLUMN     "profileDescription" TEXT,
ADD COLUMN     "skills" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "specializations" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "staffId" UUID,
ADD COLUMN     "status" "TrainerStatus" NOT NULL DEFAULT 'ACTIVE',
ADD COLUMN     "workingHoursJson" JSONB NOT NULL DEFAULT '{}';

-- AlterTable
ALTER TABLE "workout_plans" ADD COLUMN     "endDate" TIMESTAMP(3),
ADD COLUMN     "instructions" TEXT,
ADD COLUMN     "isTemplate" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "memberId" UUID,
ADD COLUMN     "replacedPlanId" UUID,
ADD COLUMN     "startDate" TIMESTAMP(3),
ADD COLUMN     "trainerId" UUID,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE "staff_activities" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "staffId" UUID NOT NULL,
    "actorUserId" UUID,
    "type" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "staff_activities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trainer_availabilities" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "trainerId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "dayOfWeek" INTEGER NOT NULL,
    "startTime" TEXT NOT NULL,
    "endTime" TEXT NOT NULL,
    "breakStartTime" TEXT,
    "breakEndTime" TEXT,
    "sessionDurationMin" INTEGER NOT NULL DEFAULT 60,
    "unavailableDates" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "trainer_availabilities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trainer_assignments" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "trainerId" UUID NOT NULL,
    "memberId" UUID NOT NULL,
    "assignedByUserId" UUID,
    "status" "AssignmentStatus" NOT NULL DEFAULT 'ACTIVE',
    "notes" TEXT,
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "unassignedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "trainer_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "exercises" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "muscleGroup" TEXT NOT NULL,
    "equipment" TEXT,
    "difficulty" "FitnessLevel" NOT NULL DEFAULT 'BEGINNER',
    "instructions" TEXT,
    "safetyNotes" TEXT,
    "defaultSets" INTEGER NOT NULL DEFAULT 3,
    "defaultReps" TEXT NOT NULL DEFAULT '10-12',
    "defaultRestSec" INTEGER NOT NULL DEFAULT 60,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdByUserId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "exercises_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workout_days" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "workoutPlanId" UUID NOT NULL,
    "dayNumber" INTEGER NOT NULL,
    "dayOfWeek" INTEGER,
    "title" TEXT NOT NULL,
    "focusArea" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "workout_days_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workout_exercises" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "workoutDayId" UUID NOT NULL,
    "exerciseId" UUID,
    "exerciseName" TEXT NOT NULL,
    "orderIndex" INTEGER NOT NULL DEFAULT 0,
    "sets" INTEGER NOT NULL DEFAULT 3,
    "repetitions" TEXT NOT NULL DEFAULT '10-12',
    "weightKg" DECIMAL(6,2),
    "restSeconds" INTEGER NOT NULL DEFAULT 60,
    "durationMinutes" INTEGER,
    "instructions" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "workout_exercises_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workout_plan_assignments" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "workoutPlanId" UUID NOT NULL,
    "memberId" UUID NOT NULL,
    "trainerId" UUID,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3),
    "status" "AssignmentStatus" NOT NULL DEFAULT 'ACTIVE',
    "completionPct" INTEGER NOT NULL DEFAULT 0,
    "notes" TEXT,
    "assignedByUserId" UUID,
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "replacedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "workout_plan_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workout_progress" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "workoutPlanId" UUID NOT NULL,
    "workoutExerciseId" UUID,
    "memberId" UUID NOT NULL,
    "trainerId" UUID,
    "recordedByUserId" UUID,
    "exerciseName" TEXT NOT NULL,
    "completed" BOOLEAN NOT NULL DEFAULT true,
    "actualSets" INTEGER NOT NULL DEFAULT 0,
    "actualRepetitions" TEXT,
    "weightUsedKg" DECIMAL(6,2),
    "durationMinutes" INTEGER,
    "completedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "memberFeedback" TEXT,
    "trainerNotes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "workout_progress_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "diet_meals" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "dietPlanId" UUID NOT NULL,
    "mealName" TEXT NOT NULL,
    "mealTiming" TEXT,
    "orderIndex" INTEGER NOT NULL DEFAULT 0,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "diet_meals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "diet_food_items" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "dietMealId" UUID NOT NULL,
    "foodName" TEXT NOT NULL,
    "portionSize" TEXT NOT NULL,
    "calories" INTEGER NOT NULL DEFAULT 0,
    "proteinGrams" DECIMAL(6,2) NOT NULL DEFAULT 0,
    "carbsGrams" DECIMAL(6,2) NOT NULL DEFAULT 0,
    "fatsGrams" DECIMAL(6,2) NOT NULL DEFAULT 0,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "diet_food_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "diet_plan_assignments" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "dietPlanId" UUID NOT NULL,
    "memberId" UUID NOT NULL,
    "trainerId" UUID,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3),
    "status" "AssignmentStatus" NOT NULL DEFAULT 'ACTIVE',
    "notes" TEXT,
    "assignedByUserId" UUID,
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "replacedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "diet_plan_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "class_attendances" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "classSessionId" UUID NOT NULL,
    "classBookingId" UUID NOT NULL,
    "memberId" UUID NOT NULL,
    "status" "ClassAttendanceStatus" NOT NULL DEFAULT 'PRESENT',
    "checkedInAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "markedByUserId" UUID,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "class_attendances_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "staff_activities_organizationId_staffId_createdAt_idx" ON "staff_activities"("organizationId", "staffId", "createdAt");

-- CreateIndex
CREATE INDEX "trainer_availabilities_organizationId_trainerId_dayOfWeek_idx" ON "trainer_availabilities"("organizationId", "trainerId", "dayOfWeek");

-- CreateIndex
CREATE INDEX "trainer_availabilities_organizationId_branchId_idx" ON "trainer_availabilities"("organizationId", "branchId");

-- CreateIndex
CREATE INDEX "trainer_assignments_organizationId_trainerId_status_idx" ON "trainer_assignments"("organizationId", "trainerId", "status");

-- CreateIndex
CREATE INDEX "trainer_assignments_organizationId_memberId_status_idx" ON "trainer_assignments"("organizationId", "memberId", "status");

-- CreateIndex
CREATE INDEX "exercises_organizationId_category_idx" ON "exercises"("organizationId", "category");

-- CreateIndex
CREATE UNIQUE INDEX "exercises_organizationId_name_key" ON "exercises"("organizationId", "name");

-- CreateIndex
CREATE INDEX "workout_days_organizationId_workoutPlanId_idx" ON "workout_days"("organizationId", "workoutPlanId");

-- CreateIndex
CREATE UNIQUE INDEX "workout_days_workoutPlanId_dayNumber_key" ON "workout_days"("workoutPlanId", "dayNumber");

-- CreateIndex
CREATE INDEX "workout_exercises_organizationId_workoutDayId_idx" ON "workout_exercises"("organizationId", "workoutDayId");

-- CreateIndex
CREATE INDEX "workout_plan_assignments_organizationId_memberId_status_idx" ON "workout_plan_assignments"("organizationId", "memberId", "status");

-- CreateIndex
CREATE INDEX "workout_plan_assignments_organizationId_workoutPlanId_idx" ON "workout_plan_assignments"("organizationId", "workoutPlanId");

-- CreateIndex
CREATE INDEX "workout_progress_organizationId_memberId_completedAt_idx" ON "workout_progress"("organizationId", "memberId", "completedAt");

-- CreateIndex
CREATE INDEX "workout_progress_organizationId_workoutPlanId_idx" ON "workout_progress"("organizationId", "workoutPlanId");

-- CreateIndex
CREATE INDEX "diet_meals_organizationId_dietPlanId_idx" ON "diet_meals"("organizationId", "dietPlanId");

-- CreateIndex
CREATE INDEX "diet_food_items_organizationId_dietMealId_idx" ON "diet_food_items"("organizationId", "dietMealId");

-- CreateIndex
CREATE INDEX "diet_plan_assignments_organizationId_memberId_status_idx" ON "diet_plan_assignments"("organizationId", "memberId", "status");

-- CreateIndex
CREATE INDEX "diet_plan_assignments_organizationId_dietPlanId_idx" ON "diet_plan_assignments"("organizationId", "dietPlanId");

-- CreateIndex
CREATE UNIQUE INDEX "class_attendances_classBookingId_key" ON "class_attendances"("classBookingId");

-- CreateIndex
CREATE INDEX "class_attendances_organizationId_classSessionId_idx" ON "class_attendances"("organizationId", "classSessionId");

-- CreateIndex
CREATE INDEX "class_attendances_organizationId_memberId_idx" ON "class_attendances"("organizationId", "memberId");

-- CreateIndex
CREATE INDEX "class_sessions_organizationId_trainerId_startsAt_endsAt_idx" ON "class_sessions"("organizationId", "trainerId", "startsAt", "endsAt");

-- CreateIndex
CREATE INDEX "diet_plans_organizationId_deletedAt_idx" ON "diet_plans"("organizationId", "deletedAt");

-- CreateIndex
CREATE INDEX "staff_organizationId_department_isActive_idx" ON "staff"("organizationId", "department", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "trainers_staffId_key" ON "trainers"("staffId");

-- CreateIndex
CREATE INDEX "workout_plans_organizationId_deletedAt_idx" ON "workout_plans"("organizationId", "deletedAt");

-- CreateIndex
CREATE INDEX "workout_plans_organizationId_memberId_idx" ON "workout_plans"("organizationId", "memberId");

-- AddForeignKey
ALTER TABLE "staff_activities" ADD CONSTRAINT "staff_activities_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_activities" ADD CONSTRAINT "staff_activities_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "staff"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trainers" ADD CONSTRAINT "trainers_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trainer_availabilities" ADD CONSTRAINT "trainer_availabilities_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trainer_availabilities" ADD CONSTRAINT "trainer_availabilities_trainerId_fkey" FOREIGN KEY ("trainerId") REFERENCES "trainers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trainer_availabilities" ADD CONSTRAINT "trainer_availabilities_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trainer_assignments" ADD CONSTRAINT "trainer_assignments_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trainer_assignments" ADD CONSTRAINT "trainer_assignments_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trainer_assignments" ADD CONSTRAINT "trainer_assignments_trainerId_fkey" FOREIGN KEY ("trainerId") REFERENCES "trainers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trainer_assignments" ADD CONSTRAINT "trainer_assignments_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "members"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exercises" ADD CONSTRAINT "exercises_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workout_plans" ADD CONSTRAINT "workout_plans_trainerId_fkey" FOREIGN KEY ("trainerId") REFERENCES "trainers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workout_plans" ADD CONSTRAINT "workout_plans_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "members"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workout_days" ADD CONSTRAINT "workout_days_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workout_days" ADD CONSTRAINT "workout_days_workoutPlanId_fkey" FOREIGN KEY ("workoutPlanId") REFERENCES "workout_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workout_exercises" ADD CONSTRAINT "workout_exercises_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workout_exercises" ADD CONSTRAINT "workout_exercises_workoutDayId_fkey" FOREIGN KEY ("workoutDayId") REFERENCES "workout_days"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workout_exercises" ADD CONSTRAINT "workout_exercises_exerciseId_fkey" FOREIGN KEY ("exerciseId") REFERENCES "exercises"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workout_plan_assignments" ADD CONSTRAINT "workout_plan_assignments_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workout_plan_assignments" ADD CONSTRAINT "workout_plan_assignments_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workout_plan_assignments" ADD CONSTRAINT "workout_plan_assignments_workoutPlanId_fkey" FOREIGN KEY ("workoutPlanId") REFERENCES "workout_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workout_plan_assignments" ADD CONSTRAINT "workout_plan_assignments_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "members"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workout_plan_assignments" ADD CONSTRAINT "workout_plan_assignments_trainerId_fkey" FOREIGN KEY ("trainerId") REFERENCES "trainers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workout_progress" ADD CONSTRAINT "workout_progress_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workout_progress" ADD CONSTRAINT "workout_progress_workoutPlanId_fkey" FOREIGN KEY ("workoutPlanId") REFERENCES "workout_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workout_progress" ADD CONSTRAINT "workout_progress_workoutExerciseId_fkey" FOREIGN KEY ("workoutExerciseId") REFERENCES "workout_exercises"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workout_progress" ADD CONSTRAINT "workout_progress_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "members"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workout_progress" ADD CONSTRAINT "workout_progress_trainerId_fkey" FOREIGN KEY ("trainerId") REFERENCES "trainers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diet_plans" ADD CONSTRAINT "diet_plans_trainerId_fkey" FOREIGN KEY ("trainerId") REFERENCES "trainers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diet_meals" ADD CONSTRAINT "diet_meals_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diet_meals" ADD CONSTRAINT "diet_meals_dietPlanId_fkey" FOREIGN KEY ("dietPlanId") REFERENCES "diet_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diet_food_items" ADD CONSTRAINT "diet_food_items_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diet_food_items" ADD CONSTRAINT "diet_food_items_dietMealId_fkey" FOREIGN KEY ("dietMealId") REFERENCES "diet_meals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diet_plan_assignments" ADD CONSTRAINT "diet_plan_assignments_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diet_plan_assignments" ADD CONSTRAINT "diet_plan_assignments_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diet_plan_assignments" ADD CONSTRAINT "diet_plan_assignments_dietPlanId_fkey" FOREIGN KEY ("dietPlanId") REFERENCES "diet_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diet_plan_assignments" ADD CONSTRAINT "diet_plan_assignments_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "members"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diet_plan_assignments" ADD CONSTRAINT "diet_plan_assignments_trainerId_fkey" FOREIGN KEY ("trainerId") REFERENCES "trainers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "class_attendances" ADD CONSTRAINT "class_attendances_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "class_attendances" ADD CONSTRAINT "class_attendances_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "class_attendances" ADD CONSTRAINT "class_attendances_classSessionId_fkey" FOREIGN KEY ("classSessionId") REFERENCES "class_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "class_attendances" ADD CONSTRAINT "class_attendances_classBookingId_fkey" FOREIGN KEY ("classBookingId") REFERENCES "class_bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "class_attendances" ADD CONSTRAINT "class_attendances_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "members"("id") ON DELETE CASCADE ON UPDATE CASCADE;

