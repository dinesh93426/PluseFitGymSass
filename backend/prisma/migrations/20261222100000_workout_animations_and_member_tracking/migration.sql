ALTER TABLE "exercises"
  ADD COLUMN IF NOT EXISTS "defaultDurationSec" INTEGER,
  ADD COLUMN IF NOT EXISTS "animationKey" TEXT,
  ADD COLUMN IF NOT EXISTS "animationUrl" TEXT,
  ADD COLUMN IF NOT EXISTS "focusAreas" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

ALTER TABLE "workout_exercises"
  ADD COLUMN IF NOT EXISTS "durationSeconds" INTEGER;

ALTER TABLE "workout_progress"
  ADD COLUMN IF NOT EXISTS "workoutDayId" UUID,
  ADD COLUMN IF NOT EXISTS "progressDate" TEXT;

CREATE INDEX IF NOT EXISTS "workout_progress_organizationId_memberId_progressDate_idx"
  ON "workout_progress"("organizationId", "memberId", "progressDate");
