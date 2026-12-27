"use client";

import {
  apiClient,
  normalizePaginatedList,
  type PaginatedListData,
} from "@/api/client";
import { API_ENDPOINTS } from "@/api/endpoints";

export interface WhatsAppConnectionRecord {
  id: string;
  status: string;
  onboardingMode?: "NEW_NUMBER" | "EXISTING_NUMBER" | "COEXISTENCE";
  coexistenceEnabled?: boolean;
  businessId?: string | null;
  wabaId: string;
  phoneNumberId: string;
  displayPhoneNumber: string;
  verifiedBusinessName: string;
  phoneVerified?: boolean;
  verifiedAt?: string | null;
  messagingPaused?: boolean;
  pauseReason?: string | null;
  lastConnectedAt: string | null;
  lastTestedAt: string | null;
  webhookConfigured: boolean;
}

export interface WhatsAppWalletSummary {
  wallet: {
    id: string;
    organizationId: string;
    balanceCredits: number;
    totalCredited: number;
    totalDebited: number;
    totalMetaSpendInr: number;
    utilityCostCredits: number;
    marketingCostCredits: number;
    authCostCredits: number;
    lowBalanceThreshold: number;
    isLowBalance: boolean;
    autoPaused: boolean;
    adminSuspended: boolean;
    pauseReason: string | null;
    updatedAt: string;
  };
  reconciliation: {
    trackedMessages: number;
    totalCreditsCharged: number;
    estimatedMetaSpendInr: number;
    actualMetaSpendInr: number;
    matchedCount: number;
    pendingCount: number;
    refundedCount: number;
    failedCount: number;
  };
  recentTransactions: Array<{
    id: string;
    type: string;
    amountCredits: number;
    previousBalance: number;
    newBalance: number;
    metaCostInr: number | null;
    reason: string;
    createdAt: string;
  }>;
}

export interface WhatsAppConnectionState {
  connected: boolean;
  status: string;
  connection: WhatsAppConnectionRecord | null;
  embeddedSignupConfigured: boolean;
}

export interface WhatsAppMessageStats {
  totalOutbound: number;
  delivered: number;
  read: number;
  failed: number;
  pending: number;
}

export const whatsappService = {
  async getConnection() {
    const res = await apiClient.get<WhatsAppConnectionState>(API_ENDPOINTS.WHATSAPP.CONNECTION);
    return res.data;
  },

  async connect(payload: Record<string, unknown>) {
    const res = await apiClient.post<Record<string, unknown>>(API_ENDPOINTS.WHATSAPP.CONNECT, payload);
    return res.data;
  },

  async connectEmbeddedSignup(payload: {
    authorizationCode: string;
    wabaId: string;
    phoneNumberId: string;
    businessId?: string;
    onboardingMode?: "NEW_NUMBER" | "EXISTING_NUMBER" | "COEXISTENCE";
    enableCoexistence?: boolean;
    registrationPin?: string;
  }) {
    const res = await apiClient.post<Record<string, unknown>>(
      API_ENDPOINTS.WHATSAPP.EMBEDDED_SIGNUP,
      payload
    );
    return res.data;
  },

  async requestPhoneVerification(payload: { codeMethod: "SMS" | "VOICE"; language?: string }) {
    const res = await apiClient.post<Record<string, unknown>>(
      API_ENDPOINTS.WHATSAPP.VERIFY_PHONE_REQUEST,
      payload
    );
    return res.data;
  },

  async confirmPhoneVerification(code: string) {
    const res = await apiClient.post<Record<string, unknown>>(
      API_ENDPOINTS.WHATSAPP.VERIFY_PHONE_CONFIRM,
      { code }
    );
    return res.data;
  },

  async getWallet() {
    const res = await apiClient.get<WhatsAppWalletSummary>(API_ENDPOINTS.WHATSAPP.WALLET);
    return res.data;
  },

  async listWalletTransactions(query?: { page?: number; limit?: number }) {
    const res = await apiClient.get<{
      items: WhatsAppWalletSummary["recentTransactions"];
      pagination: { page: number; limit: number; total: number; totalPages: number };
    }>(API_ENDPOINTS.WHATSAPP.WALLET_TRANSACTIONS, { query });
    return res.data;
  },

  async disconnect() {
    const res = await apiClient.post<Record<string, unknown>>(API_ENDPOINTS.WHATSAPP.DISCONNECT, {});
    return res.data;
  },

  async testConnection() {
    const res = await apiClient.post<Record<string, unknown>>(API_ENDPOINTS.WHATSAPP.TEST_CONNECTION, {});
    return res.data;
  },

  async listTemplates() {
    const res = await apiClient.get<{
      items?: Array<Record<string, unknown>>;
    } | Array<Record<string, unknown>>>(API_ENDPOINTS.WHATSAPP.TEMPLATES);
    return Array.isArray(res.data) ? res.data : res.data.items ?? [];
  },

  async listCampaigns(query?: { status?: string; page?: number; limit?: number }) {
    const res = await apiClient.get<PaginatedListData<Record<string, unknown>>>(
      API_ENDPOINTS.WHATSAPP.CAMPAIGNS,
      { query: query as Record<string, unknown> }
    );
    return normalizePaginatedList(res);
  },

  async createCampaign(payload: Record<string, unknown>, idempotencyKey: string) {
    const res = await apiClient.post<Record<string, unknown>>(
      API_ENDPOINTS.WHATSAPP.CAMPAIGNS,
      payload,
      { headers: { "Idempotency-Key": idempotencyKey } }
    );
    return res.data;
  },

  async createTemplate(payload: Record<string, unknown>) {
    const res = await apiClient.post<Record<string, unknown>>(API_ENDPOINTS.WHATSAPP.TEMPLATES, payload);
    return res.data;
  },

  async syncTemplates() {
    const res = await apiClient.post<Record<string, unknown>>(API_ENDPOINTS.WHATSAPP.TEMPLATE_SYNC, {});
    return res.data;
  },

  async listMessages(query?: { status?: string; page?: number; limit?: number }) {
    const res = await apiClient.get<PaginatedListData<Record<string, unknown>>>(
      API_ENDPOINTS.WHATSAPP.MESSAGES,
      { query: query as Record<string, unknown> }
    );
    return normalizePaginatedList(res);
  },

  async sendMessage(payload: Record<string, unknown>) {
    const res = await apiClient.post<Record<string, unknown>>(API_ENDPOINTS.WHATSAPP.SEND_MESSAGE, payload);
    return res.data;
  },

  async sendTestMessage(payload: {
    recipientPhone: string;
    templateName?: string;
    languageCode?: string;
    templateParameters?: Array<string | number>;
    messageType?: "TEMPLATE" | "TEXT";
    textBody?: string;
  }) {
    const res = await apiClient.post<{
      sent: boolean;
      messageId: string;
      metaMessageId: string;
      status: string;
      phoneNumberId: string;
      displayPhoneNumber: string;
      recipientPhone: string;
    }>(API_ENDPOINTS.WHATSAPP.TEST_MESSAGE, payload);
    return res.data;
  },

  async getMessageStats() {
    const res = await apiClient.get<WhatsAppMessageStats>(API_ENDPOINTS.WHATSAPP.MESSAGE_STATS);
    return res.data;
  },

  async listAutomations(query?: { branchId?: string; status?: string }) {
    const res = await apiClient.get<{
      items?: Array<Record<string, unknown>>;
    } | Array<Record<string, unknown>>>(API_ENDPOINTS.AUTOMATIONS.BASE, {
      query: query as Record<string, unknown>,
    });
    return Array.isArray(res.data) ? res.data : res.data.items ?? [];
  },

  async createAutomation(payload: Record<string, unknown>) {
    const res = await apiClient.post<Record<string, unknown>>(API_ENDPOINTS.AUTOMATIONS.BASE, payload);
    return res.data;
  },

  async activateAutomation(id: string) {
    const res = await apiClient.post<Record<string, unknown>>(API_ENDPOINTS.AUTOMATIONS.ACTIVATE(id), {});
    return res.data;
  },

  async pauseAutomation(id: string) {
    const res = await apiClient.post<Record<string, unknown>>(API_ENDPOINTS.AUTOMATIONS.PAUSE(id), {});
    return res.data;
  },

  async getAutomationLogs(id: string) {
    const res = await apiClient.get<{ items?: Array<Record<string, unknown>> } | Array<Record<string, unknown>>>(
      API_ENDPOINTS.AUTOMATIONS.LOGS(id)
    );
    return Array.isArray(res.data) ? res.data : res.data.items ?? [];
  },
};
