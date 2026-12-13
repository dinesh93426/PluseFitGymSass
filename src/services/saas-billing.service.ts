"use client";

import { apiClient, getAccessToken, getApiBaseUrl } from "@/api/client";
import { API_ENDPOINTS } from "@/api/endpoints";

export interface SaasPlan {
  id: string;
  code: string;
  name: string;
  description: string | null;
  monthlyPriceInr: string | number;
  annualPriceInr: string | number;
  currency: string;
  trialDays: number;
  trialEligible: boolean;
  maxBranches: number;
  maxMembers: number;
  maxStaff: number;
  maxWhatsappMessages: number;
  maxAiTokensPerMonth: number;
  storageGb: number;
  features: string[];
  entitlements: Record<string, boolean | number | string>;
  providerPlanIds?: Record<string, string>;
  isCustom: boolean;
}

export interface SaasBillingOverview {
  organization: { id: string; name: string; email: string; gstin: string | null };
  subscription: null | {
    id: string;
    cycle: "MONTHLY" | "ANNUAL";
    status: string;
    currentPeriodStart: string;
    currentPeriodEnd: string;
    trialEnd: string | null;
    nextBillingAt: string | null;
    cancelAtPeriodEnd: boolean;
    billingEmail: string | null;
    billingName: string | null;
    provider: string;
    subscriptionPlan: SaasPlan;
  };
  usage: { members: number; branches: number; staff: number };
  invoices: Array<{
    id: string;
    invoiceNumber: string;
    status: string;
    totalPaise: number;
    currency: string;
    createdAt: string;
    paidAt: string | null;
    pdfUrl: string | null;
    subscriptionPlan: { name: string };
  }>;
  payments: Array<{
    id: string;
    amountPaise: number;
    currency: string;
    status: string;
    method: string | null;
    createdAt: string;
    paidAt: string | null;
  }>;
}

export const saasBillingService = {
  async listPlans() {
    const response = await apiClient.get<SaasPlan[]>(API_ENDPOINTS.SAAS.PLANS, { skipAuth: true });
    return response.data;
  },

  async getCurrent() {
    const response = await apiClient.get<SaasBillingOverview>(API_ENDPOINTS.SAAS.CURRENT);
    return response.data;
  },

  async startCheckout(input: {
    planId: string;
    cycle: "MONTHLY" | "ANNUAL";
    billingName: string;
    billingEmail: string;
  }) {
    const response = await apiClient.post<{
      checkoutUrl: string | null;
      changeScheduledAt?: string | null;
    }>(
      API_ENDPOINTS.SAAS.CHECKOUT,
      input
    );
    return response.data;
  },

  async cancel(reason?: string) {
    const response = await apiClient.post(API_ENDPOINTS.SAAS.CANCEL, { reason });
    return response.data;
  },

  async reactivate() {
    const response = await apiClient.post(API_ENDPOINTS.SAAS.REACTIVATE);
    return response.data;
  },

  async downloadInvoice(id: string) {
    const token = getAccessToken();
    const response = await fetch(
      `${getApiBaseUrl()}${API_ENDPOINTS.SAAS.INVOICE_PDF(id)}`,
      {
        credentials: "include",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      }
    );
    if (!response.ok) {
      const payload = (await response.json().catch(() => null)) as { message?: string } | null;
      throw new Error(payload?.message ?? "Could not download FitBoat invoice.");
    }

    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `fitboat-invoice-${id}.pdf`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  },
};
