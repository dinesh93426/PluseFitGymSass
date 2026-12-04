import { z } from 'zod';

export const PaymentMethodSchema = z.enum([
  'CASH',
  'UPI',
  'CARD',
  'BANK_TRANSFER',
  'CHEQUE',
  'WALLET',
  'RAZORPAY_LINK',
  'UPI_AUTOPAY',
  'STRIPE',
  'TAP',
]);

export const CollectPaymentLineSchema = z.object({
  method: PaymentMethodSchema,
  amountMinor: z.number().int().positive(),
  referenceNumber: z.string().max(100).optional(),
  notes: z.string().max(300).optional(),
});

export const CreateInvoiceAndCollectSchema = z.object({
  branchId: z.string().min(1),
  memberId: z.string().optional(),
  placeOfSupply: z.string().max(10).optional(),
  dueDate: z.string().datetime().optional(),
  discountMinor: z.number().int().min(0).default(0),
  couponCode: z.string().max(40).optional(),
  applyMemberCredit: z.boolean().default(false),
  notes: z.string().max(500).optional(),
  items: z
    .array(
      z.object({
        itemType: z.string().default('MEMBERSHIP'),
        referenceId: z.string().optional(),
        description: z.string().min(1).max(240),
        hsnSac: z.string().max(20).optional(),
        quantity: z.number().int().positive().default(1),
        unitMinor: z.number().int().min(0),
        discountMinor: z.number().int().min(0).default(0),
        taxRateBps: z.number().int().min(0).max(5000).default(1800),
        taxInclusive: z.boolean().default(true),
      }),
    )
    .min(1),
  payments: z.array(CollectPaymentLineSchema).default([]),
});

export const CollectDuesSchema = z.object({
  invoiceId: z.string().min(1),
  payments: z.array(CollectPaymentLineSchema).min(1),
  applyMemberCredit: z.boolean().default(false),
});

export const PromiseToPaySchema = z.object({
  promiseToPayAt: z.string().datetime(),
  notes: z.string().max(300).optional(),
});

export const RefundPaymentSchema = z.object({
  amountMinor: z.number().int().positive(),
  reason: z.string().trim().min(2).max(300),
  issueCreditNote: z.boolean().default(true),
  invoiceId: z.string().optional(),
});

export const WriteOffInvoiceSchema = z.object({
  reason: z.string().trim().min(2).max(300),
});

export const OpenCashRegisterSchema = z.object({
  branchId: z.string().min(1),
  openingBalanceMinor: z.number().int().min(0),
  notes: z.string().max(300).optional(),
});

export const CloseCashRegisterSchema = z.object({
  actualClosingMinor: z.number().int().min(0),
  notes: z.string().max(300).optional(),
});

export const CreateExpenseSchema = z.object({
  branchId: z.string().min(1),
  categoryName: z.string().trim().min(2).max(80),
  vendorName: z.string().trim().max(120).optional(),
  title: z.string().trim().min(2).max(200),
  amountMinor: z.number().int().positive(),
  taxMinor: z.number().int().min(0).default(0),
  paymentMethod: PaymentMethodSchema.default('CASH'),
  expenseDate: z.string().datetime(),
  isRecurring: z.boolean().default(false),
  notes: z.string().max(400).optional(),
});

export type CreateInvoiceAndCollectInput = z.infer<typeof CreateInvoiceAndCollectSchema>;
export type CollectDuesInput = z.infer<typeof CollectDuesSchema>;
export type RefundPaymentInput = z.infer<typeof RefundPaymentSchema>;
export type OpenCashRegisterInput = z.infer<typeof OpenCashRegisterSchema>;
export type CloseCashRegisterInput = z.infer<typeof CloseCashRegisterSchema>;
export type CreateExpenseInput = z.infer<typeof CreateExpenseSchema>;

