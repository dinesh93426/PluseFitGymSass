import { z } from 'zod';
import { PhoneE164Schema } from './m1';

export const MemberStatusSchema = z.enum([
  'LEAD',
  'ACTIVE',
  'EXPIRING_SOON',
  'EXPIRED',
  'FROZEN',
  'CANCELLED',
  'BLOCKED',
]);

export const GenderSchema = z.enum(['MALE', 'FEMALE', 'OTHER', 'PREFER_NOT_TO_SAY']);

export const CreateMemberSchema = z.object({
  branchId: z.string().min(1),
  fullName: z.string().trim().min(2).max(150),
  phone: PhoneE164Schema,
  alternatePhone: PhoneE164Schema.optional(),
  email: z.string().email().optional(),
  gender: GenderSchema.optional(),
  dateOfBirth: z.string().datetime().optional(),
  address: z.string().max(400).optional(),
  emergencyName: z.string().max(120).optional(),
  emergencyPhone: PhoneE164Schema.optional(),
  occupation: z.string().max(100).optional(),
  idProofType: z.string().max(40).optional(),
  idProofNumber: z.string().max(80).optional(),
  bloodGroup: z.string().max(10).optional(),
  medicalNotes: z.string().max(1000).optional(),
  source: z.string().max(60).optional(),
  referredByMemberId: z.string().optional(),
  primaryTrainerId: z.string().optional(),
  tagIds: z.array(z.string()).optional(),
  customFields: z.record(z.unknown()).optional(),
  consents: z
    .array(
      z.object({
        purpose: z.enum(['MARKETING', 'WHATSAPP', 'HEALTH_DATA', 'TERMS']),
        granted: z.boolean(),
        version: z.string().default('v1'),
      }),
    )
    .optional(),
});

export const UpdateMemberSchema = CreateMemberSchema.partial().extend({
  status: MemberStatusSchema.optional(),
});

export const MemberSearchQuerySchema = z.object({
  q: z.string().optional(),
  branchId: z.string().optional(),
  status: MemberStatusSchema.optional(),
  planId: z.string().optional(),
  trainerId: z.string().optional(),
  tagId: z.string().optional(),
  expiringWithinDays: z.coerce.number().int().min(0).max(365).optional(),
  absentDays: z.coerce.number().int().min(1).max(365).optional(),
  birthdayMonth: z.coerce.number().int().min(1).max(12).optional(),
  hasDues: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const RecordConsentSchema = z.object({
  purpose: z.enum(['MARKETING', 'WHATSAPP', 'HEALTH_DATA', 'TERMS']),
  granted: z.boolean(),
  version: z.string().default('v1'),
  source: z.string().default('WEB'),
});

export const AddMemberNoteSchema = z.object({
  body: z.string().trim().min(1).max(2000),
  isPinned: z.boolean().default(false),
});

export const MergeMembersSchema = z.object({
  primaryMemberId: z.string().min(1),
  duplicateMemberId: z.string().min(1),
});

export const TransferMemberSchema = z.object({
  targetBranchId: z.string().min(1),
  reason: z.string().max(300).optional(),
});

export const PlanTypeSchema = z.enum([
  'DURATION',
  'VISIT_PACK',
  'PT_PACK',
  'CLASS_PACK',
  'DAY_PASS',
  'TRIAL_PASS',
  'DROP_IN',
  'ADD_ON',
  'RECURRING',
]);

export const CreatePlanSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().max(500).optional(),
  planType: PlanTypeSchema.default('DURATION'),
  priceMinor: z.number().int().min(0),
  admissionFeeMinor: z.number().int().min(0).default(0),
  taxInclusive: z.boolean().default(true),
  taxRateBps: z.number().int().min(0).max(5000).default(1800),
  hsnSac: z.string().max(20).optional(),
  durationDays: z.number().int().positive().optional(),
  durationMonths: z.number().int().positive().optional(),
  totalVisits: z.number().int().positive().optional(),
  totalSessions: z.number().int().positive().optional(),
  graceDays: z.number().int().min(0).max(60).default(0),
  maxFreezes: z.number().int().min(0).max(24).default(0),
  maxFreezeDays: z.number().int().min(0).max(365).default(0),
  autoRenew: z.boolean().default(false),
  allowedTimeSlots: z
    .array(z.object({ start: z.string(), end: z.string() }))
    .optional(),
  genderRestriction: GenderSchema.optional(),
  minAge: z.number().int().min(5).max(100).optional(),
  maxAge: z.number().int().min(5).max(120).optional(),
  visibleOnline: z.boolean().default(true),
  sortOrder: z.number().int().default(0),
  branchIds: z.array(z.string()).optional(),
});

export const UpdatePlanSchema = CreatePlanSchema.partial().extend({
  isActive: z.boolean().optional(),
});

export const CreateMembershipSchema = z.object({
  branchId: z.string().min(1),
  memberId: z.string().min(1),
  planId: z.string().min(1),
  startDate: z.string().datetime().optional(),
  allowedBranchIds: z.array(z.string()).optional(),
  isComplimentary: z.boolean().default(false),
  trainerId: z.string().optional(),
  queueIfActive: z.boolean().default(false),
});

export const RenewMembershipSchema = z.object({
  branchId: z.string().min(1),
  memberId: z.string().min(1),
  planId: z.string().min(1),
  gapMode: z.enum(['FROM_TODAY', 'FROM_EXPIRY']).default('FROM_TODAY'),
  trainerId: z.string().optional(),
});

export const FreezeMembershipSchema = z.object({
  frozenUntil: z.string().datetime(),
  reason: z.string().trim().min(2).max(300),
});

export const ExtendMembershipSchema = z.object({
  extraDays: z.number().int().min(1).max(365),
  reason: z.string().trim().min(2).max(300),
});

export const UpgradeMembershipSchema = z.object({
  newPlanId: z.string().min(1),
  reason: z.string().max(300).optional(),
});

export const CancelMembershipSchema = z.object({
  reason: z.string().trim().min(2).max(300),
  refundMinor: z.number().int().min(0).default(0),
});

export const PreviewImportSchema = z.object({
  branchId: z.string().min(1),
  csvContent: z.string().min(1),
  mapping: z.record(z.string()).default({}),
});

export type CreateMemberInput = z.infer<typeof CreateMemberSchema>;
export type UpdateMemberInput = z.infer<typeof UpdateMemberSchema>;
export type MemberSearchQuery = z.infer<typeof MemberSearchQuerySchema>;
export type CreatePlanInput = z.infer<typeof CreatePlanSchema>;
export type UpdatePlanInput = z.infer<typeof UpdatePlanSchema>;
export type CreateMembershipInput = z.infer<typeof CreateMembershipSchema>;
export type RenewMembershipInput = z.infer<typeof RenewMembershipSchema>;
export type FreezeMembershipInput = z.infer<typeof FreezeMembershipSchema>;
export type ExtendMembershipInput = z.infer<typeof ExtendMembershipSchema>;
export type UpgradeMembershipInput = z.infer<typeof UpgradeMembershipSchema>;
export type CancelMembershipInput = z.infer<typeof CancelMembershipSchema>;
export type PreviewImportInput = z.infer<typeof PreviewImportSchema>;

