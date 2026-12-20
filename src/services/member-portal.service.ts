"use client";

import { apiClient } from "@/api/client";
import { API_ENDPOINTS } from "@/api/endpoints";

const API_BASE = (
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:5000/api/v1"
).replace(/\/+$/, "");

// Strictly in-memory member portal access token (separate from gym owner session)
let memberAccessToken: string | null = null;

export function setMemberAccessToken(token: string | null) {
  memberAccessToken = token;
}

export function getMemberAccessToken(): string | null {
  return memberAccessToken;
}

async function memberRequest<T>(
  path: string,
  options?: {
    method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
    body?: unknown;
    skipAuth?: boolean;
    retryOn401?: boolean;
  }
): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (!options?.skipAuth && memberAccessToken) {
    headers.Authorization = `Bearer ${memberAccessToken}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    method: options?.method ?? "GET",
    headers,
    credentials: "include",
    ...(options?.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });

  if (res.status === 401 && options?.retryOn401 !== false && !options?.skipAuth) {
    // Attempt silent refresh using HttpOnly member portal refresh cookie
    const refreshed = await refreshMemberSessionSilently();
    if (refreshed) {
      return memberRequest<T>(path, { ...options, retryOn401: false });
    }
  }

  const json = (await res.json().catch(() => ({}))) as {
    success?: boolean;
    message?: string;
    data?: T;
  };

  if (!res.ok || json.success === false) {
    throw new Error(json.message || `Request failed (${res.status})`);
  }

  return json.data as T;
}

async function refreshMemberSessionSilently(): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE}${API_ENDPOINTS.MEMBER_PORTAL.REFRESH}`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
    });
    if (!res.ok) {
      memberAccessToken = null;
      return false;
    }
    const json = (await res.json().catch(() => ({}))) as {
      success?: boolean;
      data?: { accessToken?: string };
    };
    if (json.data?.accessToken) {
      memberAccessToken = json.data.accessToken;
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export interface BranchQrPublicInfo {
  gymName: string;
  tagline: string | null;
  logoUrl: string | null;
  brandColor: string;
  branchName: string;
  branchCode: string;
  city: string;
  openHours: string;
  qrVersion: number;
}

export interface MemberDashboardData {
  profile: {
    id: string;
    memberCode: string;
    fullName: string;
    avatarUrl: string | null;
    phone: string;
    email: string | null;
    gender: string;
    joinDate: string;
    status: string;
    fitnessGoal: string | null;
    gymName: string;
    gymLogoUrl: string | null;
    brandColor: string;
    currency: string;
    branchName: string;
    branchCode: string;
    branchCity: string;
    branchPhone: string;
    branchAddress: string;
    branchOpenHours: string;
  };
  currentMembership: {
    id: string;
    planName: string;
    startDate: string;
    endDate: string;
    totalDurationDays: number;
    remainingDays: number;
    finalAmountInr: number;
    paymentStatus: string;
    status: string;
    displayStatus: string;
  } | null;
  membershipHistory: Array<{
    id: string;
    planName: string;
    startDate: string;
    endDate: string;
    durationDays: number;
    finalAmountInr: number;
    paymentStatus: string;
    status: string;
    displayStatus: string;
  }>;
  expiredMemberships: Array<{
    id: string;
    planName: string;
    startDate: string;
    endDate: string;
    durationDays: number;
    originalAmountInr: number;
    paymentStatus: string;
    status: string;
  }>;
  paymentsSummary: {
    totalAmountInr: number;
    amountPaidInr: number;
    pendingAmountInr: number;
    currency: string;
    whatsappPaymentAvailable: boolean;
    needsPaymentAction: boolean;
  };
  recentPayments: Array<{
    id: string;
    receiptNo: string;
    amountInr: number;
    method: string;
    status: string;
    paidAt: string;
    referenceId: string | null;
    invoiceId: string | null;
  }>;
  invoices: Array<{
    id: string;
    invoiceNo: string;
    totalInr: number;
    amountPaidInr: number;
    balanceDueInr: number;
    status: string;
    issuedAt: string;
    dueDate: string | null;
  }>;
  pendingPaymentRequests: Array<{
    id: string;
    referenceNo: string;
    amountInr: number;
    planName: string | null;
    status: string;
    requestedAt: string;
  }>;
  attendance: {
    totalVisits: number;
    lastVisitedAt: string | null;
    recentCheckIns: Array<{
      id: string;
      checkInAt: string;
      checkOutAt: string | null;
      method: string;
      status: string;
    }>;
  };
}

export interface WhatsAppPaymentRequestResult {
  id: string;
  referenceNo: string;
  status: string;
  amountInr: number;
  currency: string;
  planName: string;
  whatsappNumber: string;
  messagePreview: string;
  whatsappUrl: string;
  notice: string;
}

export const memberPortalService = {
  // Public QR & OTP Auth
  resolveQr(token: string) {
    return memberRequest<BranchQrPublicInfo>(API_ENDPOINTS.MEMBER_PORTAL.QR(token), {
      skipAuth: true,
    });
  },
  requestOtp(payload: { qrToken: string; phone: string }) {
    return memberRequest<{
      challengeId: string;
      maskedPhone: string;
      expiresInSeconds: number;
      resendCooldownSeconds: number;
      multipleMatches: boolean;
      devOtp?: string;
      message: string;
    }>(API_ENDPOINTS.MEMBER_PORTAL.REQUEST_OTP, {
      method: "POST",
      body: payload,
      skipAuth: true,
    });
  },
  async verifyOtp(payload: { challengeId: string; otp: string }) {
    const res = await memberRequest<
      | {
          requiresAccountSelection: true;
          selectionToken: string;
          accounts: Array<{ memberCode: string; maskedName: string; status: string }>;
        }
      | {
          requiresAccountSelection: false;
          accessToken: string;
          member: { id: string; memberCode: string; fullName: string; status: string };
        }
    >(API_ENDPOINTS.MEMBER_PORTAL.VERIFY_OTP, {
      method: "POST",
      body: payload,
      skipAuth: true,
    });
    if (!res.requiresAccountSelection && res.accessToken) {
      setMemberAccessToken(res.accessToken);
    }
    return res;
  },
  async selectAccount(payload: { selectionToken: string; memberCode: string }) {
    const res = await memberRequest<{
      accessToken: string;
      member: { id: string; memberCode: string; fullName: string; status: string };
    }>(API_ENDPOINTS.MEMBER_PORTAL.SELECT_ACCOUNT, {
      method: "POST",
      body: payload,
      skipAuth: true,
    });
    setMemberAccessToken(res.accessToken);
    return res;
  },
  restoreSession: refreshMemberSessionSilently,
  async logout() {
    await memberRequest(API_ENDPOINTS.MEMBER_PORTAL.LOGOUT, {
      method: "POST",
      skipAuth: true,
    }).catch(() => undefined);
    setMemberAccessToken(null);
  },

  // Authenticated Member Endpoints
  getDashboard() {
    return memberRequest<MemberDashboardData>(API_ENDPOINTS.MEMBER_PORTAL.DASHBOARD);
  },
  getAttendance() {
    return memberRequest<{
      totalVisits: number;
      lastVisitedAt: string | null;
      calendarDays: string[];
      recentCheckIns: Array<{
        id: string;
        checkInAt: string;
        checkOutAt: string | null;
        method: string;
        status: string;
      }>;
    }>(API_ENDPOINTS.MEMBER_PORTAL.ATTENDANCE);
  },
  createWhatsAppPaymentRequest(membershipId?: string) {
    return memberRequest<WhatsAppPaymentRequestResult>(
      API_ENDPOINTS.MEMBER_PORTAL.WHATSAPP_PAYMENT_REQUEST,
      {
        method: "POST",
        body: { ...(membershipId ? { membershipId } : {}) },
      }
    );
  },
  getReceipt(paymentId: string) {
    return memberRequest<Record<string, unknown>>(API_ENDPOINTS.MEMBER_PORTAL.RECEIPT(paymentId));
  },

  // Gym Owner Admin Endpoints (uses standard owner apiClient)
  async getBranchQrStatus(branchId: string) {
    const res = await apiClient.get<{
      branch: {
        id: string;
        name: string;
        code: string;
        gymName?: string;
        totalMembers: number;
        portalActiveMembers: number;
      };
      qr: {
        id: string;
        tokenHint: string;
        qrVersion: number;
        isActive: boolean;
        lastScannedAt: string | null;
        scanCount: number;
        revokedAt: string | null;
        updatedAt: string;
        portalUrl?: string | null;
        qrDataUrl?: string | null;
      } | null;
    }>(API_ENDPOINTS.MEMBER_PORTAL_ADMIN.BRANCH_QR(branchId));
    return res.data;
  },
  async generateBranchQr(branchId: string) {
    const res = await apiClient.post<{
      id: string;
      branchId: string;
      branchName: string;
      branchCode: string;
      gymName: string;
      tokenHint: string;
      qrVersion: number;
      isActive: boolean;
      portalUrl: string;
      qrDataUrl: string;
      qrSvg: string;
    }>(API_ENDPOINTS.MEMBER_PORTAL_ADMIN.BRANCH_QR_GENERATE(branchId), {});
    return res.data;
  },
  async regenerateBranchQr(branchId: string) {
    const res = await apiClient.post<{
      id: string;
      branchId: string;
      branchName: string;
      branchCode: string;
      gymName: string;
      tokenHint: string;
      qrVersion: number;
      isActive: boolean;
      portalUrl: string;
      qrDataUrl: string;
      qrSvg: string;
    }>(API_ENDPOINTS.MEMBER_PORTAL_ADMIN.BRANCH_QR_REGENERATE(branchId), {});
    return res.data;
  },
  async recoverMemberAccount(memberId: string) {
    const res = await apiClient.post<{ memberId: string; revokedSessions: number; message: string }>(
      API_ENDPOINTS.MEMBER_PORTAL_ADMIN.MEMBER_RECOVER(memberId),
      {}
    );
    return res.data;
  },
  async getWhatsAppPaymentSettings() {
    const res = await apiClient.get<{
      whatsappBusinessNumber: string;
      whatsappPaymentTemplate: string;
      defaultTemplate: string;
      connectedCloudApiNumber: string | null;
    }>(API_ENDPOINTS.MEMBER_PORTAL_ADMIN.WHATSAPP_PAYMENT_SETTINGS);
    return res.data;
  },
  async saveWhatsAppPaymentSettings(payload: {
    whatsappBusinessNumber: string;
    whatsappPaymentTemplate?: string;
  }) {
    const res = await apiClient.patch(
      API_ENDPOINTS.MEMBER_PORTAL_ADMIN.WHATSAPP_PAYMENT_SETTINGS,
      payload
    );
    return res.data;
  },
  async listPaymentRequests(params?: { branchId?: string; status?: string }) {
    const qs = new URLSearchParams();
    if (params?.branchId) qs.set("branchId", params.branchId);
    if (params?.status) qs.set("status", params.status);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    const res = await apiClient.get<
      Array<{
        id: string;
        referenceNo: string;
        amountInr: number;
        currency: string;
        planName: string | null;
        whatsappNumber: string;
        status: "PENDING" | "VERIFIED" | "REJECTED" | "CANCELLED";
        requestedAt: string;
        verifiedAt: string | null;
        verificationNotes: string | null;
        member: { id: string; fullName: string; memberCode: string; phone: string };
        branch: { id: string; name: string; code: string };
      }>
    >(`${API_ENDPOINTS.MEMBER_PORTAL_ADMIN.PAYMENT_REQUESTS}${suffix}`);
    return res.data;
  },
  async verifyPaymentRequest(
    requestId: string,
    payload: { method: string; referenceId?: string; notes?: string }
  ) {
    const res = await apiClient.post(
      API_ENDPOINTS.MEMBER_PORTAL_ADMIN.PAYMENT_REQUEST_VERIFY(requestId),
      payload
    );
    return res.data;
  },
  async rejectPaymentRequest(requestId: string, notes?: string) {
    const res = await apiClient.post(
      API_ENDPOINTS.MEMBER_PORTAL_ADMIN.PAYMENT_REQUEST_REJECT(requestId),
      { notes }
    );
    return res.data;
  },
};
