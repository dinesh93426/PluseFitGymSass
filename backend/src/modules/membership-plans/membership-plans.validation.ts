import { PlanDurationUnit } from "@prisma/client";
import { z } from "zod";

export const createMembershipPlanSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2)
    .max(32)
    .transform((v) => v.toUpperCase())
    .optional(),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(1000).nullable().optional(),
  category: z.string().trim().min(2).max(60).default("Standard"),
  durationValue: z.coerce.number().int().min(1).max(3650).optional(),
  durationUnit: z.nativeEnum(PlanDurationUnit).optional(),
  durationDays: z.coerce.number().int().min(1).max(3650).optional(),
  basePriceInr: z.coerce.number().min(0).max(10000000).optional(),
  priceInr: z.coerce.number().min(0).max(10000000).optional(),
  registrationFeeInr: z.coerce.number().min(0).max(1000000).optional(),
  setupFeeInr: z.coerce.number().min(0).max(1000000).optional(),
  discountInr: z.coerce.number().min(0).max(1000000).optional(),
  defaultDiscountInr: z.coerce.number().min(0).max(1000000).optional(),
  taxPct: z.coerce.number().min(0).max(100).optional(),
  gstPct: z.coerce.number().min(0).max(100).optional(),
  allowedBranchIds: z.array(z.string().uuid()).default([]),
  accessScope: z.enum(["Single Branch", "All Branches"]).default("Single Branch"),
  maxAttendancePerDay: z.coerce.number().int().min(1).max(20).nullable().optional(),
  personalTrainingAccess: z.boolean().default(false),
  ptSessionsIncluded: z.coerce.number().int().min(0).max(500).default(0),
  groupClassAccess: z.boolean().default(true),
  lockerAccess: z.boolean().default(false),
  freezeAvailable: z.boolean().default(true),
  freezeLimitDays: z.coerce.number().int().min(0).max(365).default(30),
  transferAvailable: z.boolean().default(true),
  isActive: z.boolean().default(true),
});

export const updateMembershipPlanSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2)
    .max(32)
    .transform((v) => v.toUpperCase())
    .optional(),
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(1000).nullable().optional(),
  category: z.string().trim().min(2).max(60).optional(),
  durationValue: z.coerce.number().int().min(1).max(3650).optional(),
  durationUnit: z.nativeEnum(PlanDurationUnit).optional(),
  durationDays: z.coerce.number().int().min(1).max(3650).optional(),
  basePriceInr: z.coerce.number().min(0).max(10000000).optional(),
  priceInr: z.coerce.number().min(0).max(10000000).optional(),
  registrationFeeInr: z.coerce.number().min(0).max(1000000).optional(),
  setupFeeInr: z.coerce.number().min(0).max(1000000).optional(),
  discountInr: z.coerce.number().min(0).max(1000000).optional(),
  defaultDiscountInr: z.coerce.number().min(0).max(1000000).optional(),
  taxPct: z.coerce.number().min(0).max(100).optional(),
  gstPct: z.coerce.number().min(0).max(100).optional(),
  allowedBranchIds: z.array(z.string().uuid()).optional(),
  accessScope: z.enum(["Single Branch", "All Branches"]).optional(),
  maxAttendancePerDay: z.coerce.number().int().min(1).max(20).nullable().optional(),
  personalTrainingAccess: z.boolean().optional(),
  ptSessionsIncluded: z.coerce.number().int().min(0).max(500).optional(),
  groupClassAccess: z.boolean().optional(),
  lockerAccess: z.boolean().optional(),
  freezeAvailable: z.boolean().optional(),
  freezeLimitDays: z.coerce.number().int().min(0).max(365).optional(),
  transferAvailable: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

export const listMembershipPlansQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  q: z.string().trim().max(120).optional(),
  category: z.string().trim().max(60).optional(),
  isActive: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  branchId: z.string().uuid().optional(),
  durationUnit: z.nativeEnum(PlanDurationUnit).optional(),
  sortBy: z.enum(["createdAt", "name", "priceInr", "finalPriceInr", "durationDays"]).default("createdAt"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

export type CreateMembershipPlanInput = z.infer<typeof createMembershipPlanSchema>;
export type UpdateMembershipPlanInput = z.infer<typeof updateMembershipPlanSchema>;
export type ListMembershipPlansQuery = z.infer<typeof listMembershipPlansQuerySchema>;
