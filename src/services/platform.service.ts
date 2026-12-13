"use client";

import { apiClient } from "@/api/client";
import { API_ENDPOINTS } from "@/api/endpoints";

export interface OnboardingStepInfo {
  step: number;
  key: string;
  title: string;
  status: "completed" | "pending" | "skipped";
}

export interface OnboardingStateResponse {
  organizationId: string;
  onboardingCompleted: boolean;
  onboardingStep: number;
  onboardingCompletedAt: string | null;
  organization: {
    id: string;
    name: string;
    legalName: string;
    tagline: string | null;
    website: string | null;
    email: string;
    phone: string;
    address: string | null;
    city: string | null;
    state: string | null;
    country: string | null;
    gstin: string | null;
    logoUrl: string | null;
    brandColor: string;
    timezone: string;
    currency: string;
    locale: string;
  };
  taxSettings: {
    gstEnabled: boolean;
    gstin: string | null;
    legalName: string | null;
    state: string | null;
    defaultTaxRatePct: number;
    defaultTaxMode: "EXCLUSIVE" | "INCLUSIVE";
    invoicePrefix: string;
    receiptPrefix: string;
    refundPrefix: string;
    allowOverpaymentAdvance: boolean;
  } | null;
  branches: Array<{
    id: string;
    code: string;
    name: string;
    city: string | null;
    phone: string | null;
    status: string;
  }>;
  metrics: {
    branchesCount: number;
    plansCount: number;
    staffCount: number;
    membersCount: number;
    whatsappStatus: string;
  };
  steps: OnboardingStepInfo[];
  progressPct: number;
}

export type ImportEntityType =
  | "MEMBERS"
  | "MEMBERSHIP_PLANS"
  | "ACTIVE_MEMBERSHIPS"
  | "PAYMENT_HISTORY"
  | "OUTSTANDING_BALANCES"
  | "LEADS"
  | "STAFF";

export interface ImportRowError {
  rowNumber: number;
  field: string;
  message: string;
  code: string;
  raw: Record<string, string>;
}

export interface ImportPreviewResponse {
  entityType: ImportEntityType;
  fileName: string;
  totalRows: number;
  validRows: number;
  duplicateRows: number;
  invalidRows: number;
  detectedHeaders: string[];
  resolvedMapping: Record<string, string>;
  previewRows: Array<{ rowNumber: number; mapped: Record<string, string>; valid: boolean }>;
  errors: ImportRowError[];
}

export interface ImportExecuteResponse {
  jobId: string;
  status: string;
  totalRows: number;
  importedRows: number;
  skippedDuplicates: number;
  failedRows: number;
  errors: ImportRowError[];
}

export interface ImportJobRecord {
  id: string;
  entityType: ImportEntityType;
  fileName: string;
  status: string;
  totalRows: number;
  validRows: number;
  importedRows: number;
  skippedRows: number;
  failedRows: number;
  createdAt: string;
  completedAt: string | null;
}

export interface SupportTicketRecord {
  id: string;
  ticketNumber: string;
  category: "SUPPORT" | "BUG" | "FEEDBACK" | "ACCOUNT_DELETION" | "DATA_EXPORT";
  priority: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  status: "OPEN" | "IN_PROGRESS" | "RESOLVED" | "CLOSED";
  subject: string;
  description: string;
  pageUrl: string | null;
  resolutionNotes: string | null;
  createdAt: string;
}

export const platformService = {
  async getOnboardingState() {
    const res = await apiClient.get<OnboardingStateResponse>(API_ENDPOINTS.ONBOARDING.GET);
    return res.data;
  },

  async saveOnboardingProgress(payload: {
    currentStep: number;
    completedSteps?: number[];
    skippedSteps?: number[];
    organization?: Record<string, unknown>;
    taxSettings?: Record<string, unknown>;
  }) {
    const res = await apiClient.patch<{
      onboardingStep: number;
      onboardingCompleted: boolean;
      completedSteps: number[];
      skippedSteps: number[];
    }>(API_ENDPOINTS.ONBOARDING.SAVE_PROGRESS, payload);
    return res.data;
  },

  async completeOnboarding() {
    const res = await apiClient.post<{
      id: string;
      onboardingCompleted: boolean;
      onboardingStep: number;
    }>(API_ENDPOINTS.ONBOARDING.COMPLETE, {});
    return res.data;
  },

  async getImportSchemas() {
    const res = await apiClient.get<
      Record<
        ImportEntityType,
        {
          title: string;
          description: string;
          fields: Array<{ key: string; label: string; required: boolean; example: string }>;
        }
      >
    >(API_ENDPOINTS.IMPORTS.SCHEMAS);
    return res.data;
  },

  async previewCsvImport(payload: {
    entityType: ImportEntityType;
    fileName: string;
    csvContent: string;
    columnMapping?: Record<string, string>;
  }) {
    const res = await apiClient.post<ImportPreviewResponse>(API_ENDPOINTS.IMPORTS.PREVIEW, payload);
    return res.data;
  },

  async executeCsvImport(payload: {
    entityType: ImportEntityType;
    fileName: string;
    csvContent: string;
    branchId?: string;
    columnMapping?: Record<string, string>;
    atomic?: boolean;
  }) {
    const res = await apiClient.post<ImportExecuteResponse>(API_ENDPOINTS.IMPORTS.EXECUTE, payload);
    return res.data;
  },

  async getImportHistory() {
    const res = await apiClient.get<ImportJobRecord[]>(API_ENDPOINTS.IMPORTS.HISTORY);
    return res.data;
  },

  async getMonitoringSummary() {
    const res = await apiClient.get<{
      timestamp: string;
      uptimeSeconds: number;
      database: { status: string; latencyMs: number };
      redis: { status: string; latencyMs: number };
      api: {
        sampleSize: number;
        avgResponseMs: number;
        p95ResponseMs: number;
        slowRequestsCount: number;
        error5xxCount: number;
        errorRatePct: number;
      };
      queues: Record<string, number>;
      deliverability24h: { failedWhatsAppMessages: number; failedEmails: number };
      alerts: Array<{ severity: "critical" | "warning"; code: string; message: string }>;
      recentErrors: Array<{
        timestamp: string;
        source: string;
        code: string;
        message: string;
        path?: string;
      }>;
    }>(API_ENDPOINTS.MONITORING.SUMMARY);
    return res.data;
  },

  async getIntegrationsStatus() {
    const res = await apiClient.get<{
      whatsapp: {
        provider: string;
        platformWebhookConfigured: boolean;
        organizationStatus: string;
        displayPhoneNumber: string | null;
        verifiedName: string | null;
        lastTestedAt: string | null;
        failedMessages24h: number;
        errorMessage: string | null;
      };
      email: {
        configured: boolean;
        smtpHost: string | null;
        emailFrom: string;
        sent24h: number;
        failed24h: number;
      };
      paymentGateway: {
        provider: string;
        status: string;
        liveTransactionsEnabled: boolean;
        note: string;
      };
      aiProvider: {
        configured: boolean;
        provider: string;
        model: string;
        dailyTokenLimitPerOrg: number;
        status: string;
      };
      security: {
        cookieSecure: boolean;
        cookieSameSite: string;
        encryptionKeyConfigured: boolean;
        jwtSecretsStrong: boolean;
      };
    }>(API_ENDPOINTS.MONITORING.INTEGRATIONS_STATUS);
    return res.data;
  },

  async sendTestEmail(to: string) {
    const res = await apiClient.post<{ delivered: boolean; messageId?: string; error?: string }>(
      API_ENDPOINTS.MONITORING.TEST_EMAIL,
      { to }
    );
    return res.data;
  },

  async getTickets() {
    const res = await apiClient.get<SupportTicketRecord[]>(API_ENDPOINTS.SUPPORT.TICKETS);
    return res.data;
  },

  async createTicket(payload: {
    category: SupportTicketRecord["category"];
    priority: SupportTicketRecord["priority"];
    subject: string;
    description: string;
    pageUrl?: string;
  }) {
    const res = await apiClient.post<SupportTicketRecord>(API_ENDPOINTS.SUPPORT.TICKETS, payload);
    return res.data;
  },

  async getAuditLogs(page = 1, limit = 30) {
    const res = await apiClient.get<{
      items: Array<{
        id: string;
        action: string;
        targetType: string;
        targetId: string | null;
        ipAddress: string | null;
        createdAt: string;
      }>;
      pagination: { page: number; limit: number; total: number; totalPages: number };
    }>(`${API_ENDPOINTS.SUPPORT.AUDIT_LOGS}?page=${page}&limit=${limit}`);
    return res.data;
  },

  async getMaintenanceStatus() {
    const res = await apiClient.get<{ enabled: boolean; message: string }>(
      API_ENDPOINTS.SUPPORT.MAINTENANCE,
      { skipAuth: true }
    );
    return res.data;
  },

  async getConsents() {
    const res = await apiClient.get<
      Array<{ id: string; consentType: string; version: string; granted: boolean; grantedAt: string }>
    >(API_ENDPOINTS.PRIVACY.CONSENTS);
    return res.data;
  },

  async recordConsent(payload: {
    consentType: "PRIVACY_POLICY" | "TERMS_OF_SERVICE" | "WHATSAPP_MARKETING" | "EMAIL_NOTIFICATIONS";
    version?: string;
    granted: boolean;
  }) {
    const res = await apiClient.post(API_ENDPOINTS.PRIVACY.CONSENTS, payload);
    return res.data;
  },

  async exportOrganizationData() {
    const res = await apiClient.get<Record<string, unknown>>(API_ENDPOINTS.PRIVACY.DATA_EXPORT);
    return res.data;
  },

  async requestAccountDeletion(payload: { reason: string; confirmOrganizationName: string }) {
    const res = await apiClient.post(API_ENDPOINTS.PRIVACY.ACCOUNT_DELETION, payload);
    return res.data;
  },
};
