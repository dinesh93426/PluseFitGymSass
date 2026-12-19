"use client";

const API_BASE = (
  process.env.NEXT_PUBLIC_API_BASE_URL?.trim() || "http://localhost:5000/api/v1"
).replace(/\/+$/, "");

let memberAccessToken: string | null = null;

export function setMemberAccessToken(token: string | null) {
  memberAccessToken = token;
}

export function getMemberAccessToken(): string | null {
  return memberAccessToken;
}

async function refreshMemberSessionSilently(): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE}/member-portal/auth/refresh`, {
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

export const memberApi = {
  resolveQr(token: string) {
    return memberRequest<BranchQrPublicInfo>(`/member-portal/qr/${encodeURIComponent(token)}`, {
      skipAuth: true,
    });
  },

  async mobileLogin(payload: { qrToken: string; phone: string; memberCode?: string }) {
    const res = await memberRequest<
      | {
          requiresAccountSelection: true;
          accounts: Array<{ memberCode: string; maskedName: string; status: string }>;
        }
      | {
          requiresAccountSelection: false;
          lowSecurityAccess: boolean;
          accessToken: string;
          member: { id: string; memberCode: string; fullName: string; status: string };
        }
    >("/member-portal/auth/mobile-login", {
      method: "POST",
      body: payload,
      skipAuth: true,
    });
    if (!res.requiresAccountSelection && res.accessToken) {
      setMemberAccessToken(res.accessToken);
    }
    return res;
  },

  restoreSession: refreshMemberSessionSilently,

  async logout() {
    await memberRequest("/member-portal/auth/logout", {
      method: "POST",
      skipAuth: true,
    }).catch(() => undefined);
    setMemberAccessToken(null);
  },

  getDashboard() {
    return memberRequest<MemberDashboardData>("/member-portal/dashboard");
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
    }>("/member-portal/attendance");
  },

  createWhatsAppPaymentRequest(membershipId?: string) {
    return memberRequest<WhatsAppPaymentRequestResult>("/member-portal/payments/whatsapp-request", {
      method: "POST",
      body: { ...(membershipId ? { membershipId } : {}) },
    });
  },

  getReceipt(paymentId: string) {
    return memberRequest<Record<string, unknown>>(`/member-portal/payments/${paymentId}/receipt`);
  },
};
