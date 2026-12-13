import {
  FollowUpStatus,
  FollowUpType,
  Gender,
  LeadPriority,
  LeadScoreCategory,
  LeadSource,
  LeadStage,
  TrialStatus,
  TrialType,
} from "@prisma/client";
import { z } from "zod";

const phoneSchema = z
  .string()
  .trim()
  .min(8, "Phone number must be at least 8 characters")
  .max(24, "Phone number must not exceed 24 characters")
  .refine((v) => (v.match(/\d/g) ?? []).length >= 5, {
    message: "Valid phone number required (at least 5 digits)",
  });

const optionalEmailSchema = z
  .union([z.string().trim().email("Valid email required").toLowerCase(), z.literal("")])
  .transform((v) => (v === "" ? null : v))
  .nullable()
  .optional();

const optionalDateSchema = z
  .union([z.string().trim().min(1), z.null()])
  .optional()
  .refine((v) => !v || !Number.isNaN(Date.parse(v)), { message: "Invalid date format" });

export const createLeadSchema = z.object({
  branchId: z.string().uuid(),
  fullName: z.string().trim().min(2).max(160),
  phone: phoneSchema,
  email: optionalEmailSchema,
  gender: z.nativeEnum(Gender).nullable().optional(),
  age: z.coerce.number().int().min(10).max(110).nullable().optional(),
  dateOfBirth: optionalDateSchema,
  location: z.string().trim().max(160).nullable().optional(),
  source: z.nativeEnum(LeadSource).default("WALK_IN"),
  interestedPlanId: z.string().uuid().nullable().optional(),
  interestPlan: z.string().trim().max(120).nullable().optional(),
  fitnessGoal: z.string().trim().max(160).nullable().optional(),
  estimatedValueInr: z.coerce.number().min(0).max(10000000).optional(),
  budget: z.coerce.number().min(0).max(10000000).optional(),
  stage: z.nativeEnum(LeadStage).optional(),
  status: z.nativeEnum(LeadStage).optional(),
  priority: z.nativeEnum(LeadPriority).default("MEDIUM"),
  assignedStaffUserId: z.string().uuid().nullable().optional(),
  nextFollowUpAt: optionalDateSchema,
  notes: z.string().trim().max(2000).nullable().optional(),
});

export const updateLeadSchema = z.object({
  branchId: z.string().uuid().optional(),
  fullName: z.string().trim().min(2).max(160).optional(),
  phone: phoneSchema.optional(),
  email: optionalEmailSchema,
  gender: z.nativeEnum(Gender).nullable().optional(),
  age: z.coerce.number().int().min(10).max(110).nullable().optional(),
  dateOfBirth: optionalDateSchema,
  location: z.string().trim().max(160).nullable().optional(),
  source: z.nativeEnum(LeadSource).optional(),
  interestedPlanId: z.string().uuid().nullable().optional(),
  interestPlan: z.string().trim().max(120).nullable().optional(),
  fitnessGoal: z.string().trim().max(160).nullable().optional(),
  estimatedValueInr: z.coerce.number().min(0).max(10000000).optional(),
  budget: z.coerce.number().min(0).max(10000000).optional(),
  stage: z.nativeEnum(LeadStage).optional(),
  status: z.nativeEnum(LeadStage).optional(),
  priority: z.nativeEnum(LeadPriority).optional(),
  lostReason: z.string().trim().max(500).nullable().optional(),
  nextFollowUpAt: optionalDateSchema,
  notes: z.string().trim().max(2000).nullable().optional(),
});

export const listLeadsQuerySchema = z.object({
  branchId: z.string().uuid().optional(),
  stage: z.nativeEnum(LeadStage).optional(),
  status: z.nativeEnum(LeadStage).optional(),
  source: z.nativeEnum(LeadSource).optional(),
  priority: z.nativeEnum(LeadPriority).optional(),
  scoreCategory: z.nativeEnum(LeadScoreCategory).optional(),
  assignedStaffUserId: z.string().uuid().optional(),
  includeArchived: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  dateFrom: optionalDateSchema,
  dateTo: optionalDateSchema,
  q: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  sortBy: z
    .enum(["createdAt", "updatedAt", "fullName", "score", "priority", "nextFollowUpAt"])
    .default("createdAt"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

export const assignLeadSchema = z.object({
  assignedStaffUserId: z.string().uuid(),
  reason: z.string().trim().max(400).optional(),
});

export const createFollowUpSchema = z.object({
  assignedStaffUserId: z.string().uuid().optional(),
  scheduledAt: z
    .string()
    .trim()
    .refine((v) => !Number.isNaN(Date.parse(v)), { message: "Valid scheduledAt timestamp required" }),
  type: z.nativeEnum(FollowUpType).default("PHONE_CALL"),
  notes: z.string().trim().max(1000).nullable().optional(),
});

export const updateFollowUpSchema = z.object({
  assignedStaffUserId: z.string().uuid().optional(),
  scheduledAt: optionalDateSchema,
  type: z.nativeEnum(FollowUpType).optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
});

export const completeFollowUpSchema = z.object({
  outcome: z.string().trim().min(2).max(500),
  notes: z.string().trim().max(1000).nullable().optional(),
});

export const cancelFollowUpSchema = z.object({
  reason: z.string().trim().min(2).max(500).default("Cancelled"),
});

export const listFollowUpsQuerySchema = z.object({
  branchId: z.string().uuid().optional(),
  status: z.nativeEnum(FollowUpStatus).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const createTrialSchema = z.object({
  branchId: z.string().uuid().optional(),
  trainerId: z.string().uuid().nullable().optional(),
  startTime: z
    .string()
    .trim()
    .refine((v) => !Number.isNaN(Date.parse(v)), { message: "Valid startTime required" }),
  durationMinutes: z.coerce.number().int().min(15).max(240).default(45),
  workoutCategory: z.string().trim().max(80).nullable().optional(),
  trialType: z.nativeEnum(TrialType).default("FREE"),
  feeInr: z.coerce.number().min(0).max(50000).default(0),
  notes: z.string().trim().max(1000).nullable().optional(),
});

export const updateTrialSchema = z.object({
  trainerId: z.string().uuid().nullable().optional(),
  startTime: optionalDateSchema,
  durationMinutes: z.coerce.number().int().min(15).max(240).optional(),
  workoutCategory: z.string().trim().max(80).nullable().optional(),
  status: z.nativeEnum(TrialStatus).optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
});

export const completeTrialSchema = z.object({
  attended: z.boolean().default(true),
  outcome: z.string().trim().min(2).max(500),
  notes: z.string().trim().max(1000).nullable().optional(),
});

export const cancelTrialSchema = z.object({
  reason: z.string().trim().min(2).max(500).default("Cancelled"),
});

export const convertLeadSchema = z.object({
  branchId: z.string().uuid().optional(),
  firstName: z.string().trim().min(1).max(80).optional(),
  lastName: z.string().trim().max(80).nullable().optional(),
  fullName: z.string().trim().min(2).max(160).optional(),
  phone: phoneSchema.optional(),
  email: optionalEmailSchema,
  gender: z.nativeEnum(Gender).optional(),
  dateOfBirth: optionalDateSchema,
  address: z.string().trim().max(250).nullable().optional(),
  city: z.string().trim().max(80).nullable().optional(),
  state: z.string().trim().max(80).nullable().optional(),
  country: z.string().trim().max(80).nullable().optional(),
  postalCode: z.string().trim().max(20).nullable().optional(),
  emergencyContactName: z.string().trim().max(120).nullable().optional(),
  emergencyContactRelation: z.string().trim().max(60).nullable().optional(),
  emergencyContactPhone: z
    .union([phoneSchema, z.literal("")])
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional(),
  assignedTrainerId: z.string().uuid().nullable().optional(),
  fitnessGoal: z.string().trim().max(120).nullable().optional(),
  medicalNotes: z.string().trim().max(2000).nullable().optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
  membershipPlanId: z.string().uuid().optional(),
  startDate: optionalDateSchema,
  discountInr: z.coerce.number().min(0).max(1000000).optional(),
  paymentStatus: z.enum(["PAID", "PARTIALLY_PAID", "PENDING"]).default("PENDING"),
  paymentReference: z.string().trim().max(120).nullable().optional(),
});

export const importLeadsSchema = z
  .object({
    branchId: z.string().uuid(),
    csv: z.string().trim().min(5).max(500000).optional(),
    rows: z.array(z.record(z.unknown())).max(500).optional(),
    returnErrorCsv: z.boolean().default(false),
  })
  .refine((d) => Boolean(d.csv || (d.rows && d.rows.length > 0)), {
    message: "Either csv text or rows array is required",
  });

export const crmDashboardQuerySchema = z.object({
  branchId: z.string().uuid().optional(),
  dateFrom: optionalDateSchema,
  dateTo: optionalDateSchema,
});

export type CreateLeadInput = z.infer<typeof createLeadSchema>;
export type UpdateLeadInput = z.infer<typeof updateLeadSchema>;
export type ListLeadsQuery = z.infer<typeof listLeadsQuerySchema>;
export type AssignLeadInput = z.infer<typeof assignLeadSchema>;
export type CreateFollowUpInput = z.infer<typeof createFollowUpSchema>;
export type UpdateFollowUpInput = z.infer<typeof updateFollowUpSchema>;
export type CompleteFollowUpInput = z.infer<typeof completeFollowUpSchema>;
export type ListFollowUpsQuery = z.infer<typeof listFollowUpsQuerySchema>;
export type CreateTrialInput = z.infer<typeof createTrialSchema>;
export type UpdateTrialInput = z.infer<typeof updateTrialSchema>;
export type CompleteTrialInput = z.infer<typeof completeTrialSchema>;
export type ConvertLeadInput = z.infer<typeof convertLeadSchema>;
export type ImportLeadsInput = z.infer<typeof importLeadsSchema>;
export type CrmDashboardQuery = z.infer<typeof crmDashboardQuerySchema>;
