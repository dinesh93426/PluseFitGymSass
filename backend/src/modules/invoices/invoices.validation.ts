import { InvoiceStatus, TaxMode } from "@prisma/client";
import { z } from "zod";

const optionalDateSchema = z
  .string()
  .trim()
  .refine((v) => !Number.isNaN(Date.parse(v)), { message: "Invalid date format" })
  .optional();

export const invoiceItemInputSchema = z.object({
  description: z.string().trim().min(2).max(240),
  hsnSacCode: z.string().trim().max(24).nullable().optional(),
  membershipPlanId: z.string().uuid().nullable().optional(),
  quantity: z.coerce.number().positive().max(10000).default(1),
  unitPriceInr: z.coerce.number().min(0).max(100000000),
  discountInr: z.coerce.number().min(0).max(100000000).default(0),
  taxRatePct: z.coerce.number().min(0).max(100).optional(),
  taxMode: z.nativeEnum(TaxMode).optional(),
});

export const createInvoiceSchema = z.object({
  memberId: z.string().uuid(),
  branchId: z.string().uuid().optional(),
  membershipId: z.string().uuid().nullable().optional(),
  issueDate: optionalDateSchema,
  dueDate: optionalDateSchema,
  placeOfSupplyState: z.string().trim().max(80).nullable().optional(),
  taxMode: z.nativeEnum(TaxMode).optional(),
  discountInr: z.coerce.number().min(0).max(100000000).default(0),
  notes: z.string().trim().max(1000).nullable().optional(),
  issueImmediately: z.boolean().default(false),
  items: z.array(invoiceItemInputSchema).min(1, "At least one line item is required"),
});

export const updateDraftInvoiceSchema = z.object({
  dueDate: optionalDateSchema,
  placeOfSupplyState: z.string().trim().max(80).nullable().optional(),
  taxMode: z.nativeEnum(TaxMode).optional(),
  discountInr: z.coerce.number().min(0).max(100000000).optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
  items: z.array(invoiceItemInputSchema).min(1).optional(),
});

export const voidInvoiceSchema = z.object({
  reason: z.string().trim().min(3).max(500),
});

export const listInvoicesQuerySchema = z.object({
  memberId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  status: z.nativeEnum(InvoiceStatus).optional(),
  overdueOnly: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  dateFrom: optionalDateSchema,
  dateTo: optionalDateSchema,
  q: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  sortBy: z.enum(["createdAt", "issueDate", "dueDate", "totalInr", "balanceDueInr", "status"]).default("createdAt"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

export type InvoiceItemInput = z.infer<typeof invoiceItemInputSchema>;
export type CreateInvoiceInput = z.infer<typeof createInvoiceSchema>;
export type UpdateDraftInvoiceInput = z.infer<typeof updateDraftInvoiceSchema>;
export type VoidInvoiceInput = z.infer<typeof voidInvoiceSchema>;
export type ListInvoicesQuery = z.infer<typeof listInvoicesQuerySchema>;
