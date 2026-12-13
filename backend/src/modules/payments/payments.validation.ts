import { PaymentMethod, PaymentStatus } from "@prisma/client";
import { z } from "zod";

const optionalDateSchema = z
  .string()
  .trim()
  .refine((v) => !Number.isNaN(Date.parse(v)), { message: "Invalid date format" })
  .optional();

export const paymentAllocationInputSchema = z.object({
  invoiceId: z.string().uuid(),
  amountInr: z.coerce.number().positive().max(100000000),
});

export const createPaymentSchema = z.object({
  memberId: z.string().uuid(),
  branchId: z.string().uuid().optional(),
  membershipId: z.string().uuid().nullable().optional(),
  invoiceId: z.string().uuid().nullable().optional(),
  allocations: z.array(paymentAllocationInputSchema).optional(),
  amountInr: z.coerce.number().positive("Payment amount must be greater than zero").max(100000000),
  method: z.nativeEnum(PaymentMethod),
  status: z.enum(["PENDING", "SUCCESS", "FAILED"]).default("SUCCESS"),
  paidAt: optionalDateSchema,
  referenceId: z.string().trim().max(120).nullable().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
  idempotencyKey: z.string().trim().min(4).max(128).optional(),
});

export const listPaymentsQuerySchema = z.object({
  memberId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  invoiceId: z.string().uuid().optional(),
  membershipId: z.string().uuid().optional(),
  method: z.nativeEnum(PaymentMethod).optional(),
  status: z.nativeEnum(PaymentStatus).optional(),
  dateFrom: optionalDateSchema,
  dateTo: optionalDateSchema,
  q: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  sortBy: z.enum(["paidAt", "createdAt", "amountInr", "status", "method"]).default("paidAt"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

export const createRefundSchema = z.object({
  amountInr: z.coerce.number().positive("Refund amount must be greater than zero").max(100000000),
  reason: z.string().trim().min(3).max(500),
  refundDate: optionalDateSchema,
  referenceId: z.string().trim().max(120).nullable().optional(),
  idempotencyKey: z.string().trim().min(4).max(128).optional(),
});

export type CreatePaymentInput = z.infer<typeof createPaymentSchema>;
export type ListPaymentsQuery = z.infer<typeof listPaymentsQuerySchema>;
export type CreateRefundInput = z.infer<typeof createRefundSchema>;
