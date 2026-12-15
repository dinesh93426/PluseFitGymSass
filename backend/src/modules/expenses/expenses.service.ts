import { Prisma } from "@prisma/client";
import { prisma } from "../../config/database";
import { AuthenticatedContext } from "../../middleware/tenantContext";
import { AppError } from "../../utils/apiResponse";
import { ExpenseInput, ListExpensesQuery } from "./expenses.validation";

function branchScope(caller: AuthenticatedContext, branchId?: string): Prisma.ExpenseWhereInput {
  if (branchId && !caller.allBranchesAccess && !caller.branchIds.includes(branchId)) {
    throw new AppError("Forbidden: you do not have access to this branch", 403);
  }
  return branchId
    ? { branchId }
    : caller.allBranchesAccess
      ? {}
      : { branchId: { in: caller.branchIds } };
}

function serializeExpense(expense: Prisma.ExpenseGetPayload<Prisma.ExpenseDefaultArgs>) {
  return {
    id: expense.id,
    organizationId: expense.organizationId,
    branchId: expense.branchId,
    title: expense.title,
    category: expense.category,
    vendor: expense.vendor,
    amountInr: Number(expense.amountInr),
    expenseDate: expense.expenseDate,
    paymentMode: expense.paymentMode,
    status: expense.status,
    notes: expense.notes,
    receiptFileName: expense.receiptFileName,
    createdAt: expense.createdAt,
    updatedAt: expense.updatedAt,
  };
}

function toExpenseData(
  input: ExpenseInput
): Pick<
  Prisma.ExpenseUncheckedCreateInput,
  | "branchId"
  | "title"
  | "category"
  | "vendor"
  | "amountInr"
  | "expenseDate"
  | "paymentMode"
  | "status"
  | "notes"
  | "receiptFileName"
> {
  return {
    branchId: input.branchId,
    title: input.title,
    category: input.category,
    vendor: input.vendor,
    amountInr: input.amountInr,
    expenseDate: new Date(input.expenseDate),
    paymentMode: input.paymentMode,
    status: input.status,
    notes: input.notes ?? null,
    receiptFileName: input.receiptFileName ?? null,
  };
}

async function assertBranchBelongsToOrganization(
  organizationId: string,
  branchId: string
) {
  const branch = await prisma.branch.findFirst({
    where: { id: branchId, organizationId },
    select: { id: true },
  });
  if (!branch) throw new AppError("Branch not found", 404);
}

export async function listExpenses(caller: AuthenticatedContext, query: ListExpensesQuery) {
  const where: Prisma.ExpenseWhereInput = {
    organizationId: caller.organizationId,
    ...branchScope(caller, query.branchId),
    ...(query.category ? { category: query.category } : {}),
    ...(query.status ? { status: query.status } : {}),
  };
  const skip = (query.page - 1) * query.limit;
  const [total, items] = await Promise.all([
    prisma.expense.count({ where }),
    prisma.expense.findMany({
      where,
      orderBy: [{ expenseDate: "desc" }, { createdAt: "desc" }],
      skip,
      take: query.limit,
    }),
  ]);

  return {
    items: items.map(serializeExpense),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
  };
}

export async function createExpense(caller: AuthenticatedContext, input: ExpenseInput) {
  await assertBranchBelongsToOrganization(caller.organizationId, input.branchId);
  const expense = await prisma.expense.create({
    data: {
      ...toExpenseData(input),
      organizationId: caller.organizationId,
    },
  });
  return serializeExpense(expense);
}

export async function updateExpense(
  caller: AuthenticatedContext,
  expenseId: string,
  input: ExpenseInput
) {
  const where: Prisma.ExpenseWhereInput = {
    id: expenseId,
    organizationId: caller.organizationId,
    ...branchScope(caller),
  };
  const existing = await prisma.expense.findFirst({ where, select: { id: true } });
  if (!existing) throw new AppError("Expense not found", 404);
  await assertBranchBelongsToOrganization(caller.organizationId, input.branchId);

  const expense = await prisma.expense.update({
    where: { id: existing.id },
    data: toExpenseData(input),
  });
  return serializeExpense(expense);
}

export async function deleteExpense(caller: AuthenticatedContext, expenseId: string) {
  const where: Prisma.ExpenseWhereInput = {
    id: expenseId,
    organizationId: caller.organizationId,
    ...branchScope(caller),
  };
  const existing = await prisma.expense.findFirst({ where, select: { id: true } });
  if (!existing) throw new AppError("Expense not found", 404);
  await prisma.expense.delete({ where: { id: existing.id } });
}
