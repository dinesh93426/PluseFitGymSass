-- CreateEnum
CREATE TYPE "LeadPriority" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'URGENT');

-- CreateEnum
CREATE TYPE "LeadScoreCategory" AS ENUM ('COLD', 'WARM', 'HOT');

-- CreateEnum
CREATE TYPE "TrialType" AS ENUM ('FREE', 'PAID');

-- CreateEnum
CREATE TYPE "TrialStatus" AS ENUM ('SCHEDULED', 'CONFIRMED', 'COMPLETED', 'CANCELLED', 'NO_SHOW');

-- AlterEnum
ALTER TYPE "LeadStage" ADD VALUE 'FOLLOW_UP';

-- AlterEnum
ALTER TYPE "LeadSource" ADD VALUE 'PHONE_CALL';

-- AlterEnum
ALTER TYPE "FollowUpType" ADD VALUE 'IN_PERSON';
ALTER TYPE "FollowUpType" ADD VALUE 'OTHER';

-- AlterEnum
ALTER TYPE "FollowUpStatus" ADD VALUE 'CANCELLED';
ALTER TYPE "FollowUpStatus" ADD VALUE 'MISSED';
