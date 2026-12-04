import { z } from 'zod';

export const PhoneE164Schema = z
  .string()
  .trim()
  .regex(/^\+[1-9]\d{7,14}$/, 'Phone must be in E.164 format (e.g. +919876543210)');

export const OtpPurposeSchema = z.enum(['LOGIN', 'SIGNUP', 'VERIFY_PHONE', '2FA']);

export const RequestOtpSchema = z.object({
  phone: PhoneE164Schema,
  purpose: OtpPurposeSchema.default('LOGIN'),
});

export const VerifyOtpSchema = z.object({
  phone: PhoneE164Schema,
  code: z.string().trim().regex(/^\d{6}$/, 'OTP must be a 6-digit code'),
  purpose: OtpPurposeSchema.default('LOGIN'),
  accountId: z.string().optional(),
  deviceName: z.string().max(120).optional(),
});

export const PasswordLoginSchema = z.object({
  identifier: z.string().trim().min(3),
  password: z.string().min(8).max(128),
  accountId: z.string().optional(),
  deviceName: z.string().max(120).optional(),
});

export const RefreshTokenSchema = z.object({
  refreshToken: z.string().min(20),
});

export const SignupAccountSchema = z.object({
  phone: PhoneE164Schema,
  otpCode: z.string().trim().regex(/^\d{6}$/, 'OTP must be a 6-digit code'),
  ownerName: z.string().trim().min(2).max(120),
  ownerEmail: z.string().email().optional(),
  businessName: z.string().trim().min(2).max(150),
  branchName: z.string().trim().min(2).max(120).default('Main Branch'),
  countryCode: z.string().trim().length(2).default('IN'),
  currency: z.enum(['INR', 'AED', 'SAR', 'QAR', 'KWD', 'BHD', 'OMR']).default('INR'),
  timezone: z.string().trim().min(3).default('Asia/Kolkata'),
  taxRegime: z.enum(['NONE', 'INDIA_GST', 'GCC_VAT']).default('INDIA_GST'),
  taxRegistrationNo: z.string().trim().max(32).optional(),
  locale: z.enum(['en', 'hi', 'ml', 'ta', 'ar']).default('en'),
  deviceName: z.string().max(120).optional(),
});

export const UpdateAccountSchema = z.object({
  businessName: z.string().trim().min(2).max(150).optional(),
  legalName: z.string().trim().max(180).optional().nullable(),
  ownerEmail: z.string().email().optional().nullable(),
  defaultTimezone: z.string().trim().min(3).optional(),
  defaultLocale: z.enum(['en', 'hi', 'ml', 'ta', 'ar']).optional(),
  taxRegime: z.enum(['NONE', 'INDIA_GST', 'GCC_VAT']).optional(),
  taxRegistrationNo: z.string().trim().max(32).optional().nullable(),
  brandColorHex: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/)
    .optional()
    .nullable(),
  isDemoMode: z.boolean().optional(),
  aiFeaturesEnabled: z.boolean().optional(),
});

export const CreateBranchSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2)
    .max(24)
    .regex(/^[A-Z0-9_-]+$/i),
  name: z.string().trim().min(2).max(120),
  phone: PhoneE164Schema.optional(),
  email: z.string().email().optional(),
  addressLine1: z.string().max(200).optional(),
  city: z.string().max(100).optional(),
  state: z.string().max(100).optional(),
  stateCode: z.string().max(10).optional(),
  postalCode: z.string().max(20).optional(),
  countryCode: z.string().length(2).default('IN'),
  timezone: z.string().min(3).default('Asia/Kolkata'),
  taxRegistrationNo: z.string().max(32).optional(),
  invoicePrefix: z.string().min(1).max(16).default('INV'),
  memberCodePrefix: z.string().min(1).max(16).default('MEM'),
  maxCapacity: z.number().int().positive().optional(),
});

export const UpdateBranchSchema = CreateBranchSchema.partial().extend({
  isActive: z.boolean().optional(),
});

export const CreateRoleSchema = z.object({
  name: z.string().trim().min(2).max(60),
  systemRole: z.enum([
    'OWNER',
    'BRANCH_MANAGER',
    'RECEPTIONIST',
    'TRAINER',
    'ACCOUNTANT',
    'MEMBER',
  ]),
  description: z.string().max(240).optional(),
  permissionCodes: z.array(z.string()).default([]),
});

export const UpdateRolePermissionsSchema = z.object({
  permissionCodes: z.array(z.string()),
});

export const InviteStaffUserSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  phone: PhoneE164Schema,
  email: z.string().email().optional(),
  roleId: z.string().min(1),
  branchIds: z.array(z.string().min(1)).min(1),
  allBranches: z.boolean().default(false),
});

export const UpdateUserAssignmentSchema = z.object({
  roleId: z.string().min(1),
  branchIds: z.array(z.string().min(1)).min(1),
  allBranches: z.boolean().default(false),
  isActive: z.boolean().optional(),
});

export const UpsertSettingsSchema = z.object({
  branchId: z.string().optional().nullable(),
  data: z.record(z.unknown()),
});

export const SettingsNamespaceSchema = z.enum([
  'billing',
  'access',
  'notifications',
  'branding',
  'policies',
]);

export type RequestOtpInput = z.infer<typeof RequestOtpSchema>;
export type VerifyOtpInput = z.infer<typeof VerifyOtpSchema>;
export type PasswordLoginInput = z.infer<typeof PasswordLoginSchema>;
export type SignupAccountInput = z.infer<typeof SignupAccountSchema>;
export type UpdateAccountInput = z.infer<typeof UpdateAccountSchema>;
export type CreateBranchInput = z.infer<typeof CreateBranchSchema>;
export type UpdateBranchInput = z.infer<typeof UpdateBranchSchema>;
export type CreateRoleInput = z.infer<typeof CreateRoleSchema>;
export type UpdateRolePermissionsInput = z.infer<typeof UpdateRolePermissionsSchema>;
export type InviteStaffUserInput = z.infer<typeof InviteStaffUserSchema>;
export type UpdateUserAssignmentInput = z.infer<typeof UpdateUserAssignmentSchema>;
export type SettingsNamespace = z.infer<typeof SettingsNamespaceSchema>;
