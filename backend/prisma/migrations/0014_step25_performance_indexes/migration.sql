-- CreateIndex
CREATE INDEX "invoices_organizationId_status_dueDate_idx" ON "invoices"("organizationId", "status", "dueDate");

-- CreateIndex
CREATE INDEX "leads_organizationId_deletedAt_isArchived_createdAt_idx" ON "leads"("organizationId", "deletedAt", "isArchived", "createdAt");

-- CreateIndex
CREATE INDEX "members_organizationId_deletedAt_createdAt_idx" ON "members"("organizationId", "deletedAt", "createdAt");

-- CreateIndex
CREATE INDEX "members_organizationId_status_lastVisitAt_idx" ON "members"("organizationId", "status", "lastVisitAt");

-- CreateIndex
CREATE INDEX "memberships_organizationId_status_endDate_idx" ON "memberships"("organizationId", "status", "endDate");
