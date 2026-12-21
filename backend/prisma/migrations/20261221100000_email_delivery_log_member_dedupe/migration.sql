ALTER TABLE "email_delivery_logs"
  ADD COLUMN IF NOT EXISTS "memberId" UUID,
  ADD COLUMN IF NOT EXISTS "membershipId" UUID,
  ADD COLUMN IF NOT EXISTS "dedupeKey" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "email_delivery_logs_dedupeKey_key"
  ON "email_delivery_logs"("dedupeKey");

CREATE INDEX IF NOT EXISTS "email_delivery_logs_organizationId_memberId_kind_createdAt_idx"
  ON "email_delivery_logs"("organizationId", "memberId", "kind", "createdAt");
