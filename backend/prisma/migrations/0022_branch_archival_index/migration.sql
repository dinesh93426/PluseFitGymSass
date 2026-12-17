-- Preserve existing branch rows and add a composite lookup index for active/archived tenant queries.
CREATE INDEX "branches_organizationId_deletedAt_status_idx"
ON "branches"("organizationId", "deletedAt", "status");
