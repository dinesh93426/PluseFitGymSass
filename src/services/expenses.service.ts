"use client";

import {
  apiClient,
  normalizePaginatedList,
  type PaginatedListData,
} from "@/api/client";
import { API_ENDPOINTS } from "@/api/endpoints";
import type { Expense } from "@/types/gym";

export type ExpenseWritePayload = Omit<Expense, "id" | "gymId">;

function toApiExpense(expense: ExpenseWritePayload) {
  const category = expense.category
    .replace(/\s+/g, "_")
    .toUpperCase();
  const paymentMode =
    expense.paymentMode === "Bank Transfer"
      ? "BANK_TRANSFER"
      : expense.paymentMode === "Corporate Card"
        ? "CARD"
        : expense.paymentMode.toUpperCase();

  return {
    branchId: expense.branchId,
    title: expense.title,
    category,
    vendor: expense.vendor,
    amountInr: expense.amount,
    expenseDate: expense.date,
    paymentMode,
    status: expense.status.toUpperCase(),
    notes: expense.notes ?? null,
    receiptFileName: expense.receiptFileName ?? null,
  };
}

export const expensesService = {
  async list(query?: { branchId?: string; page?: number; limit?: number }) {
    const res = await apiClient.get<PaginatedListData<Record<string, unknown>>>(
      API_ENDPOINTS.EXPENSES.BASE,
      { query: query as Record<string, unknown> }
    );
    return normalizePaginatedList(res);
  },

  async create(payload: ExpenseWritePayload) {
    const res = await apiClient.post<Record<string, unknown>>(
      API_ENDPOINTS.EXPENSES.BASE,
      toApiExpense(payload)
    );
    return res.data;
  },

  async update(id: string, payload: ExpenseWritePayload) {
    const res = await apiClient.patch<Record<string, unknown>>(
      API_ENDPOINTS.EXPENSES.BY_ID(id),
      toApiExpense(payload)
    );
    return res.data;
  },

  async delete(id: string) {
    await apiClient.delete(API_ENDPOINTS.EXPENSES.BY_ID(id));
  },
};
