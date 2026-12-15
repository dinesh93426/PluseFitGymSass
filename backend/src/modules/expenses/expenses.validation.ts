import { ExpenseCategory, ExpenseStatus, PaymentMethod } from "@prisma/client";
import { z } from "zod";

const expenseInputSchema = z.object({
  branchId: z.string().uuid(),
  title: z.string().trim().min(3).max(160),
  category: z.nativeEnum(ExpenseCategory),
  vendor: z.string().trim().min(2).max(160),
  amountInr: z.coerce.number().positive().max(100000000),
  expenseDate: z
    .string()
    .trim()
    .refine((value) => !Number.isNaN(Date.parse(value)), { message: "Invalid expense date" }),
  paymentMode: z.nativeEnum(PaymentMethod),
  status: z.nativeEnum(ExpenseStatus),
  notes: z.string().trim().max(1000).nullable().optional(),
  receiptFileName: z.string().trim().max(255).nullable().optional(),
});

export const createExpenseSchema = expenseInputSchema;
export const updateExpenseSchema = expenseInputSchema;

export const listExpensesQuerySchema = z.object({
  branchId: z.string().uuid().optional(),
  category: z.nativeEnum(ExpenseCategory).optional(),
  status: z.nativeEnum(ExpenseStatus).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(100),
});

export type ExpenseInput = z.infer<typeof expenseInputSchema>;
export type ListExpensesQuery = z.infer<typeof listExpensesQuerySchema>;
