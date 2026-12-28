-- Non-destructive additive composite indexes for high-frequency multi-tenant dashboard, billing, and platform analytics queries.

CREATE INDEX IF NOT EXISTS "organizations_deletedAt_createdAt_idx"
  ON "organizations"("deletedAt", "createdAt");

CREATE INDEX IF NOT EXISTS "organization_subscriptions_organizationId_createdAt_idx"
  ON "organization_subscriptions"("organizationId", "createdAt");

CREATE INDEX IF NOT EXISTS "organization_subscriptions_status_nextBillingAt_idx"
  ON "organization_subscriptions"("status", "nextBillingAt");

CREATE INDEX IF NOT EXISTS "saas_invoices_status_paidAt_idx"
  ON "saas_invoices"("status", "paidAt");

CREATE INDEX IF NOT EXISTS "saas_payments_status_createdAt_idx"
  ON "saas_payments"("status", "createdAt");

CREATE INDEX IF NOT EXISTS "members_organizationId_deletedAt_status_idx"
  ON "members"("organizationId", "deletedAt", "status");

CREATE INDEX IF NOT EXISTS "memberships_organizationId_status_paymentStatus_idx"
  ON "memberships"("organizationId", "status", "paymentStatus");

CREATE INDEX IF NOT EXISTS "memberships_organizationId_createdAt_idx"
  ON "memberships"("organizationId", "createdAt");

CREATE INDEX IF NOT EXISTS "invoices_organizationId_status_balanceDueInr_idx"
  ON "invoices"("organizationId", "status", "balanceDueInr");

CREATE INDEX IF NOT EXISTS "payments_organizationId_status_paidAt_idx"
  ON "payments"("organizationId", "status", "paidAt");
