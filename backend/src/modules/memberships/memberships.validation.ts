import { MembershipStatus, PaymentStatus } from "@prisma/client";
import { z } from "zod";

const optionalDateString = z
  .string()
  .trim()
  .min(1)
  .refine((v) => !Number.isNaN(Date.parse(v)), { message: "Invalid date format" })
  .optional();

export const assignMembershipSchema = z.object({
  memberId: z.string().uuid(),
  membershipPlanId: z.string().uuid(),
  branchId: z.string().uuid().optional(),
  startDate: optionalDateString,
  discountInr: z.coerce.number().min(0).max(1000000).optional(),
  paymentStatus: z.enum(["PAID", "PARTIALLY_PAID", "PENDING", "OVERDUE"]).default("PENDING"),
  paymentReference: z.string().trim().max(120).nullable().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
  idempotencyKey: z.string().trim().min(4).max(128).optional(),
});

export const listMembershipsQuerySchema = z.object({
  memberId: z.string().uuid().optional(),
  planId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  status: z.nativeEnum(MembershipStatus).optional(),
  paymentStatus: z.nativeEnum(PaymentStatus).optional(),
  startDateFrom: optionalDateString,
  startDateTo: optionalDateString,
  endDateFrom: optionalDateString,
  endDateTo: optionalDateString,
  expiringWithinDays: z.coerce.number().int().min(0).max(365).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  sortBy: z.enum(["createdAt", "startDate", "endDate", "finalAmountInr", "status"]).default("createdAt"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

export const expiringMembershipsQuerySchema = z.object({
  days: z.coerce.number().int().min(0).max(365).optional(),
  bucket: z.enum(["expired", "today", "3d", "7d", "15d", "30d"]).optional(),
  branchId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const renewMembershipSchema = z.object({
  membershipPlanId: z.string().uuid().optional(),
  startDate: optionalDateString,
  customDurationDays: z.coerce.number().int().min(1).max(3650).optional(),
  discountInr: z.coerce.number().min(0).max(1000000).optional(),
  paymentStatus: z.enum(["PAID", "PARTIALLY_PAID", "PENDING"]).default("PENDING"),
  paymentReference: z.string().trim().max(120).nullable().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
  idempotencyKey: z.string().trim().min(4).max(128).optional(),
});

export const freezeMembershipSchema = z.object({
  startDate: z
    .string()
    .trim()
    .refine((v) => !Number.isNaN(Date.parse(v)), { message: "Valid startDate required" }),
  endDate: z
    .string()
    .trim()
    .refine((v) => !Number.isNaN(Date.parse(v)), { message: "Valid endDate required" }),
  reason: z.string().trim().min(3).max(500),
});

export const resumeMembershipSchema = z.object({
  resumeDate: optionalDateString,
  reason: z.string().trim().max(500).optional(),
});

export const transferMembershipSchema = z.object({
  destinationBranchId: z.string().uuid(),
  transferDate: optionalDateString,
  reason: z.string().trim().min(3).max(500),
});

export type AssignMembershipInput = z.infer<typeof assignMembershipSchema>;
export type ListMembershipsQuery = z.infer<typeof listMembershipsQuerySchema>;
export type ExpiringMembershipsQuery = z.infer<typeof expiringMembershipsQuerySchema>;
export type RenewMembershipInput = z.infer<typeof renewMembershipSchema>;
export type FreezeMembershipInput = z.infer<typeof freezeMembershipSchema>;
export type ResumeMembershipInput = z.infer<typeof resumeMembershipSchema>;
export type TransferMembershipInput = z.infer<typeof transferMembershipSchema>;
