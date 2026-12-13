-- AlterTable
ALTER TABLE "invoices" ADD COLUMN     "createdByUserId" UUID,
ADD COLUMN     "igstInr" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN     "isInterState" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "issuedAt" TIMESTAMP(3),
ADD COLUMN     "issuedByUserId" UUID,
ADD COLUMN     "notes" TEXT,
ADD COLUMN     "placeOfSupplyState" TEXT,
ADD COLUMN     "snapshotJson" JSONB,
ADD COLUMN     "taxMode" "TaxMode" NOT NULL DEFAULT 'EXCLUSIVE',
ADD COLUMN     "taxTotalInr" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN     "voidReason" TEXT,
ADD COLUMN     "voidedAt" TIMESTAMP(3),
ADD COLUMN     "voidedByUserId" UUID,
ALTER COLUMN "status" SET DEFAULT 'DRAFT';

-- AlterTable
ALTER TABLE "payments" ADD COLUMN     "createdByUserId" UUID,
ADD COLUMN     "idempotencyKey" TEXT,
ADD COLUMN     "isVerifiedWebhook" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "refundedAmountInr" DECIMAL(12,2) NOT NULL DEFAULT 0,
ALTER COLUMN "status" SET DEFAULT 'SUCCESS';

-- CreateTable
CREATE TABLE "organization_tax_settings" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "gstEnabled" BOOLEAN NOT NULL DEFAULT true,
    "gstin" TEXT,
    "legalName" TEXT,
    "state" TEXT,
    "defaultTaxRatePct" DECIMAL(5,2) NOT NULL DEFAULT 18,
    "defaultTaxMode" "TaxMode" NOT NULL DEFAULT 'EXCLUSIVE',
    "allowOverpaymentAdvance" BOOLEAN NOT NULL DEFAULT false,
    "invoicePrefix" TEXT NOT NULL DEFAULT 'INV',
    "receiptPrefix" TEXT NOT NULL DEFAULT 'RCP',
    "refundPrefix" TEXT NOT NULL DEFAULT 'RFN',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "organization_tax_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoice_sequences" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "fiscalYear" TEXT NOT NULL,
    "prefix" TEXT NOT NULL,
    "nextNumber" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "invoice_sequences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoice_items" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "invoiceId" UUID NOT NULL,
    "membershipPlanId" UUID,
    "description" TEXT NOT NULL,
    "hsnSacCode" TEXT,
    "quantity" DECIMAL(10,2) NOT NULL DEFAULT 1,
    "unitPriceInr" DECIMAL(12,2) NOT NULL,
    "discountInr" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "taxRatePct" DECIMAL(5,2) NOT NULL DEFAULT 18,
    "taxMode" "TaxMode" NOT NULL DEFAULT 'EXCLUSIVE',
    "taxableAmountInr" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "cgstInr" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "sgstInr" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "igstInr" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "taxAmountInr" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "lineTotalInr" DECIMAL(12,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "invoice_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_allocations" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "paymentId" UUID NOT NULL,
    "invoiceId" UUID NOT NULL,
    "memberId" UUID NOT NULL,
    "allocatedAmountInr" DECIMAL(12,2) NOT NULL,
    "allocatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdByUserId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_allocations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refunds" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "paymentId" UUID NOT NULL,
    "memberId" UUID NOT NULL,
    "refundNo" TEXT NOT NULL,
    "amountInr" DECIMAL(12,2) NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "RefundStatus" NOT NULL DEFAULT 'PROCESSED',
    "refundDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "referenceId" TEXT,
    "idempotencyKey" TEXT,
    "createdByUserId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "refunds_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "organization_tax_settings_organizationId_key" ON "organization_tax_settings"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "invoice_sequences_organizationId_fiscalYear_prefix_key" ON "invoice_sequences"("organizationId", "fiscalYear", "prefix");

-- CreateIndex
CREATE INDEX "invoice_items_organizationId_invoiceId_idx" ON "invoice_items"("organizationId", "invoiceId");

-- CreateIndex
CREATE INDEX "payment_allocations_organizationId_invoiceId_idx" ON "payment_allocations"("organizationId", "invoiceId");

-- CreateIndex
CREATE INDEX "payment_allocations_organizationId_memberId_idx" ON "payment_allocations"("organizationId", "memberId");

-- CreateIndex
CREATE UNIQUE INDEX "payment_allocations_paymentId_invoiceId_key" ON "payment_allocations"("paymentId", "invoiceId");

-- CreateIndex
CREATE INDEX "refunds_organizationId_paymentId_idx" ON "refunds"("organizationId", "paymentId");

-- CreateIndex
CREATE INDEX "refunds_organizationId_memberId_refundDate_idx" ON "refunds"("organizationId", "memberId", "refundDate");

-- CreateIndex
CREATE UNIQUE INDEX "refunds_organizationId_refundNo_key" ON "refunds"("organizationId", "refundNo");

-- CreateIndex
CREATE UNIQUE INDEX "refunds_organizationId_idempotencyKey_key" ON "refunds"("organizationId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "invoices_organizationId_branchId_status_idx" ON "invoices"("organizationId", "branchId", "status");

-- CreateIndex
CREATE INDEX "invoices_organizationId_dueDate_idx" ON "invoices"("organizationId", "dueDate");

-- CreateIndex
CREATE INDEX "payments_organizationId_branchId_status_paidAt_idx" ON "payments"("organizationId", "branchId", "status", "paidAt");

-- CreateIndex
CREATE UNIQUE INDEX "payments_organizationId_idempotencyKey_key" ON "payments"("organizationId", "idempotencyKey");

-- AddForeignKey
ALTER TABLE "organization_tax_settings" ADD CONSTRAINT "organization_tax_settings_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_sequences" ADD CONSTRAINT "invoice_sequences_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "invoices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
