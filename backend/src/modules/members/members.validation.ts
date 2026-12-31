import { Gender, LeadSource, MemberNoteCategory, MemberStatus, MembershipStatus } from "@prisma/client";
import { z } from "zod";

const optionalEmailSchema = z
  .union([z.string().trim().email("Valid email address required").toLowerCase(), z.literal("")])
  .transform((val) => (val === "" ? null : val))
  .nullable()
  .optional();

const phoneSchema = z
  .string()
  .trim()
  .min(8, "Phone number must be at least 8 characters")
  .max(24, "Phone number must not exceed 24 characters")
  .refine((v) => (v.match(/\d/g) ?? []).length >= 5, {
    message: "Valid phone number required (at least 5 digits)",
  });

const optionalIsoDateSchema = z
  .union([z.string().trim().min(1), z.null()])
  .optional()
  .refine((v) => !v || !Number.isNaN(Date.parse(v)), {
    message: "Invalid date format",
  });

const avatarUrlSchema = z
  .union([
    z
      .string()
      .trim()
      .max(600000, "Member photo is too large (max ~450KB)")
      .refine(
        (v) =>
          v.startsWith("https://") ||
          v.startsWith("http://") ||
          /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(v),
        { message: "Avatar must be a valid HTTP(S) URL or base64 image (PNG/JPEG/WebP)" }
      ),
    z.literal("").transform(() => null),
    z.null(),
  ])
  .optional();

export const createMemberSchema = z
  .object({
    branchId: z.string().uuid(),
    memberCode: z.string().trim().min(2).max(32).optional(),
    firstName: z.string().trim().min(1).max(80).optional(),
    lastName: z.string().trim().max(80).nullable().optional(),
    fullName: z.string().trim().min(2).max(160).optional(),
    avatarUrl: avatarUrlSchema,
    dateOfBirth: optionalIsoDateSchema,
    gender: z.nativeEnum(Gender).default("MALE"),
    email: optionalEmailSchema,
    phone: phoneSchema,
    address: z.string().trim().max(250).nullable().optional(),
    addressLine: z.string().trim().max(250).nullable().optional(),
    city: z.string().trim().max(80).nullable().optional(),
    state: z.string().trim().max(80).nullable().optional(),
    country: z.string().trim().max(80).nullable().optional(),
    postalCode: z.string().trim().max(20).nullable().optional(),
    emergencyContact: z.string().trim().max(160).nullable().optional(),
    emergencyContactName: z.string().trim().max(120).nullable().optional(),
    emergencyContactRelation: z.string().trim().max(60).nullable().optional(),
    emergencyContactPhone: z
      .union([phoneSchema, z.literal("")])
      .transform((v) => (v === "" ? null : v))
      .nullable()
      .optional(),
    assignedTrainerId: z.string().uuid().nullable().optional(),
    source: z.nativeEnum(LeadSource).default("WALK_IN"),
    status: z.nativeEnum(MemberStatus).default("ACTIVE"),
    joinDate: optionalIsoDateSchema,
    fitnessGoal: z.string().trim().max(120).nullable().optional(),
    medicalNotes: z.string().trim().max(2000).nullable().optional(),
    notes: z.string().trim().max(2000).nullable().optional(),
    tags: z.array(z.string().trim().min(1).max(40)).max(25).default([]),
    whatsappOptIn: z.boolean().default(true),
    whatsappPromotionalOptIn: z.boolean().default(false),
  })
  .refine((data) => Boolean(data.fullName || data.firstName), {
    message: "Either fullName or firstName is required",
    path: ["fullName"],
  });

export const updateMemberSchema = z.object({
  branchId: z.string().uuid().optional(),
  firstName: z.string().trim().min(1).max(80).optional(),
  lastName: z.string().trim().max(80).nullable().optional(),
  fullName: z.string().trim().min(2).max(160).optional(),
  avatarUrl: avatarUrlSchema,
  dateOfBirth: optionalIsoDateSchema,
  gender: z.nativeEnum(Gender).optional(),
  email: optionalEmailSchema,
  phone: phoneSchema.optional(),
  address: z.string().trim().max(250).nullable().optional(),
  addressLine: z.string().trim().max(250).nullable().optional(),
  city: z.string().trim().max(80).nullable().optional(),
  state: z.string().trim().max(80).nullable().optional(),
  country: z.string().trim().max(80).nullable().optional(),
  postalCode: z.string().trim().max(20).nullable().optional(),
  emergencyContact: z.string().trim().max(160).nullable().optional(),
  emergencyContactName: z.string().trim().max(120).nullable().optional(),
  emergencyContactRelation: z.string().trim().max(60).nullable().optional(),
  emergencyContactPhone: z
    .union([phoneSchema, z.literal("")])
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional(),
  assignedTrainerId: z.string().uuid().nullable().optional(),
  source: z.nativeEnum(LeadSource).optional(),
  status: z.nativeEnum(MemberStatus).optional(),
  joinDate: optionalIsoDateSchema,
  fitnessGoal: z.string().trim().max(120).nullable().optional(),
  medicalNotes: z.string().trim().max(2000).nullable().optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(25).optional(),
});

export const searchMembersQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  name: z.string().trim().max(120).optional(),
  phone: z.string().trim().max(40).optional(),
  email: z.string().trim().max(120).optional(),
  memberId: z.string().trim().max(40).optional(),
  memberCode: z.string().trim().max(40).optional(),
  branchId: z.string().uuid().optional(),
  trainerId: z.string().uuid().optional(),
  status: z.nativeEnum(MemberStatus).optional(),
  membershipStatus: z.nativeEnum(MembershipStatus).optional(),
  registeredFrom: optionalIsoDateSchema,
  registeredTo: optionalIsoDateSchema,
  gender: z.nativeEnum(Gender).optional(),
  tags: z.union([z.string(), z.array(z.string())]).optional(),
  includeArchived: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  sortBy: z
    .enum(["createdAt", "joinDate", "fullName", "memberCode", "status", "lastVisitAt"])
    .default("createdAt"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

export const memberProfileQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

export const createMemberNoteSchema = z.object({
  category: z.nativeEnum(MemberNoteCategory).default("INTERNAL"),
  title: z.string().trim().min(1).max(120).nullable().optional(),
  content: z.string().trim().min(1).max(3000),
});

export const updateMemberNoteSchema = z.object({
  category: z.nativeEnum(MemberNoteCategory).optional(),
  title: z.string().trim().min(1).max(120).nullable().optional(),
  content: z.string().trim().min(1).max(3000).optional(),
});

export type CreateMemberInput = z.infer<typeof createMemberSchema>;
export type UpdateMemberInput = z.infer<typeof updateMemberSchema>;
export type SearchMembersQuery = z.infer<typeof searchMembersQuerySchema>;
export type CreateMemberNoteInput = z.infer<typeof createMemberNoteSchema>;
export type UpdateMemberNoteInput = z.infer<typeof updateMemberNoteSchema>;
