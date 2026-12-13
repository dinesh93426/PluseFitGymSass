ALTER TABLE "users"
    ADD COLUMN "alternatePhone" TEXT;

ALTER TABLE "organizations"
    ADD COLUMN "alternatePhone" TEXT,
    ADD COLUMN "postalCode" TEXT,
    ADD COLUMN "businessType" TEXT,
    ADD COLUMN "businessDescription" TEXT;

ALTER TABLE "subscription_plans"
    ADD COLUMN "category" TEXT;

ALTER TABLE "users"
    ADD COLUMN "mustChangePassword" BOOLEAN NOT NULL DEFAULT false;
