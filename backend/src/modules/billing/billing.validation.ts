import { PaymentMethod, TaxMode } from "@prisma/client";
import { z } from "zod";

const optionalDateSchema = z
  .string()
  .trim()
  .refine((v) => !Number.isNaN(Date.parse(v)), { message: "Invalid date format" })
  .optional();

export const updateTaxSettingsSchema = z.object({
  gstEnabled: z.boolean().optional(),
  gstin: z.string().trim().max(20).nullable().optional(),
  legalName: z.string().trim().max(160).nullable().optional(),
  state: z.string().trim().max(80).nullable().optional(),
  defaultTaxRatePct: z.coerce.number().min(0).max(100).optional(),
  defaultTaxMode: z.nativeEnum(TaxMode).optional(),
  allowOverpaymentAdvance: z.boolean().optional(),
  invoicePrefix: z.string().trim().min(2).max(12).toUpperCase().optional(),
  receiptPrefix: z.string().trim().min(2).max(12).toUpperCase().optional(),
  refundPrefix: z.string().trim().min(2).max(12).toUpperCase().optional(),
});

export const billingQuerySchema = z.object({
  branchId: z.string().uuid().optional(),
  dateFrom: optionalDateSchema,
  dateTo: optionalDateSchema,
  method: z.nativeEnum(PaymentMethod).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type UpdateTaxSettingsInput = z.infer<typeof updateTaxSettingsSchema>;
export type BillingQuery = z.infer<typeof billingQuerySchema>;
