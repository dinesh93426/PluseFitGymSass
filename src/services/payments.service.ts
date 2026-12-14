"use client";

import { apiClient, getAccessToken, getApiBaseUrl } from "@/api/client";
import { API_ENDPOINTS } from "@/api/endpoints";

export const paymentsService = {
  async getTaxSettings() {
    const res = await apiClient.get<{
      gstEnabled: boolean;
      defaultTaxRatePct: number;
      defaultTaxMode: "EXCLUSIVE" | "INCLUSIVE";
    }>(API_ENDPOINTS.BILLING.TAX_SETTINGS);
    return res.data;
  },

  async listPayments(query?: { branchId?: string; status?: string; method?: string; memberId?: string; page?: number; limit?: number }) {
    const res = await apiClient.get<{
      items: Array<Record<string, unknown>>;
      pagination: { page: number; limit: number; total: number; totalPages: number };
    }>(API_ENDPOINTS.PAYMENTS.BASE, { query: query as Record<string, unknown> });
    return res.data;
  },

  async createPayment(payload: Record<string, unknown>) {
    const res = await apiClient.post<Record<string, unknown>>(API_ENDPOINTS.PAYMENTS.BASE, payload);
    return res.data;
  },

  async refundPayment(id: string, payload: { amountInr: number; reason: string }) {
    const res = await apiClient.post<Record<string, unknown>>(API_ENDPOINTS.PAYMENTS.REFUND(id), payload);
    return res.data;
  },

  async getPaymentStats(branchId?: string) {
    const res = await apiClient.get<Record<string, unknown>>(API_ENDPOINTS.PAYMENTS.STATS, {
      query: { branchId },
    });
    return res.data;
  },

  async listInvoices(query?: { branchId?: string; status?: string; memberId?: string; page?: number; limit?: number }) {
    const res = await apiClient.get<{
      items: Array<Record<string, unknown>>;
      pagination: { page: number; limit: number; total: number; totalPages: number };
    }>(API_ENDPOINTS.INVOICES.BASE, { query: query as Record<string, unknown> });
    return res.data;
  },

  async createInvoice(payload: Record<string, unknown>) {
    const res = await apiClient.post<Record<string, unknown>>(API_ENDPOINTS.INVOICES.BASE, payload);
    return res.data;
  },

  async issueInvoice(id: string) {
    const res = await apiClient.post<Record<string, unknown>>(API_ENDPOINTS.INVOICES.ISSUE(id), {});
    return res.data;
  },

  async voidInvoice(id: string, reason: string) {
    const res = await apiClient.post<Record<string, unknown>>(API_ENDPOINTS.INVOICES.VOID(id), { reason });
    return res.data;
  },

  async downloadInvoicePdf(id: string, fileName = `invoice-${id}.pdf`) {
    const token = getAccessToken();
    const res = await fetch(`${getApiBaseUrl()}${API_ENDPOINTS.INVOICES.PDF(id)}`, {
      credentials: "include",
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    });
    if (!res.ok) throw new Error("Failed to download invoice PDF");
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
  },

  async getBillingDashboard(branchId?: string) {
    const res = await apiClient.get<Record<string, unknown>>(API_ENDPOINTS.BILLING.DASHBOARD, {
      query: { branchId },
    });
    return res.data;
  },

  async getDuesReport(branchId?: string) {
    const res = await apiClient.get<Record<string, unknown>>(API_ENDPOINTS.BILLING.REPORT_DUES, {
      query: { branchId },
    });
    return res.data;
  },
};
