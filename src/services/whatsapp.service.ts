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

export interface CentralizedScheduleItem {
  scheduleKey: "RENEWAL_7D" | "RENEWAL_3D" | "RENEWAL_1D" | "EXPIRY_0D" | "BIRTHDAY";
  label: string;
  automationId: string | null;
  status: string;
  enabled: boolean;
  triggerEvent: string;
  triggerOffsetDays: number | null;
  executionCount: number;
  lastTriggeredAt: string | null;
  templateName: string | null;
  templateApprovalStatus: string;
}

export interface CentralizedWhatsAppOverview {
  service: {
    mode: "CENTRALIZED" | "DEDICATED";
    managedBy: "VYQORA" | "GYM";
    connected: boolean;
    senderDisplayName: string;
    status: "ACTIVE" | "EXHAUSTED" | "SUSPENDED" | "UNCONFIGURED";
    exhaustedMessage: string | null;
  };
  wallet: {
    availableCredits: number;
    totalAllocatedCredits: number;
    usedCredits: number;
    utilityCostCredits: number;
    marketingCostCredits: number;
    authCostCredits: number;
    autoPaused: boolean;
    adminSuspended: boolean;
    pauseReason: string | null;
    lowBalanceThreshold: number;
    isLowBalance: boolean;
    recentTransactions: WhatsAppWalletSummary["recentTransactions"];
  };
  schedules: CentralizedScheduleItem[];
  stats: WhatsAppMessageStats;
  recentMessages: Array<Record<string, unknown>>;
  consentSummary?: {
    totalMembers: number;
    optedInCount: number;
    transactionalOnlyCount: number;
    optedOutCount: number;
    missingConsentCount: number;
  };
}

export interface WhatsAppMessageStats {
  totalOutbound: number;
  sent?: number;
  delivered: number;
  read: number;
  failed: number;
  pending: number;
}

export const whatsappService = {
  async getCentralizedOverview() {
    const res = await apiClient.get<CentralizedWhatsAppOverview>(
      API_ENDPOINTS.WHATSAPP.CENTRALIZED_OVERVIEW
    );
    return res.data;
  },

  async toggleCentralizedSchedule(payload: {
    scheduleKey: "ALL" | "RENEWAL_7D" | "RENEWAL_3D" | "RENEWAL_1D" | "EXPIRY_0D" | "BIRTHDAY";
    enabled: boolean;
  }) {
    const res = await apiClient.post<{
      updated: Array<{ scheduleKey: string; status: string }>;
      blocked: Array<{ scheduleKey: string; reason: string }>;
      schedules: CentralizedScheduleItem[];
    }>(API_ENDPOINTS.WHATSAPP.CENTRALIZED_TOGGLE, payload);
    return res.data;
  },

  async upsertConsent(payload: {
    memberId?: string;
    phone?: string;
    transactionalStatus?: "OPTED_IN" | "OPTED_OUT";
    promotionalStatus?: "OPTED_IN" | "OPTED_OUT";
    optedOut?: boolean;
  }) {
    const res = await apiClient.post<Record<string, unknown>>(
      API_ENDPOINTS.WHATSAPP.CONSENT,
      payload
    );
    return res.data;
  },

  async syncMemberConsents() {
    const res = await apiClient.post<{
      updatedCount: number;
      skippedOptOutCount: number;
      summary: NonNullable<CentralizedWhatsAppOverview["consentSummary"]>;
    }>(API_ENDPOINTS.WHATSAPP.SYNC_MEMBER_CONSENTS, {});
    return res.data;
  },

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

  async retryCampaignFailed(campaignId: string) {
    const res = await apiClient.post<{
      retriedCount: number;
      sentCount: number;
      failedCount: number;
      firstError: string | null;
    }>(API_ENDPOINTS.WHATSAPP.CAMPAIGN_RETRY_FAILED(campaignId), {});
    return res.data;
  },

  async uploadOfferMedia(payload: {
    fileName: string;
    mimeType: "image/jpeg" | "image/png" | "image/webp";
    dataBase64: string;
  }) {
    const res = await apiClient.post<{
      mediaId: string;
      mediaUrl: string;
      mimeType: string;
      bytes: number;
    }>(API_ENDPOINTS.WHATSAPP.MEDIA_UPLOAD, payload);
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
      phoneNumberId?: string;
      senderDisplayName?: string;
      displayPhoneNumber?: string;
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
