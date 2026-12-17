ALTER TABLE "trainers"
ADD COLUMN "baseSalaryInr" DECIMAL(10,2) NOT NULL DEFAULT 0;

UPDATE "trainers" AS trainer
SET "baseSalaryInr" = staff."baseSalaryInr"
FROM "staff" AS staff
WHERE trainer."staffId" = staff."id";
