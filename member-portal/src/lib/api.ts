"use client";

const API_BASE = (
  process.env.NEXT_PUBLIC_API_BASE_URL?.trim() || "http://localhost:5000/api/v1"
).replace(/\/+$/, "");

const MEMBER_AT_KEY = "fitboat_member_at";
const MEMBER_RT_KEY = "fitboat_member_rt";

let memberAccessToken: string | null = null;

function readMemberStorage(key: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeMemberStorage(key: string, val: string | null) {
  if (typeof window === "undefined") return;
  try {
    if (val) window.localStorage.setItem(key, val);
    else window.localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

export function setMemberAccessToken(token: string | null) {
  memberAccessToken = token;
  writeMemberStorage(MEMBER_AT_KEY, token);
}

export function setMemberRefreshToken(token: string | null) {
  writeMemberStorage(MEMBER_RT_KEY, token);
}

export function getMemberAccessToken(): string | null {
  if (!memberAccessToken) {
    memberAccessToken = readMemberStorage(MEMBER_AT_KEY);
  }
  return memberAccessToken;
}

function isMemberJwtFresh(token: string | null, bufferMs = 30_000): boolean {
  if (!token) return false;
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return false;
    const payloadJson = atob(parts[1]!.replace(/-/g, "+").replace(/_/g, "/"));
    const payload = JSON.parse(payloadJson) as { exp?: number };
    return typeof payload.exp === "number" && payload.exp * 1000 > Date.now() + bufferMs;
  } catch {
    return false;
  }
}

async function restoreMemberSession(): Promise<boolean> {
  const existing = getMemberAccessToken();
  if (isMemberJwtFresh(existing)) {
    return true;
  }
  return refreshMemberSessionSilently();
}

async function refreshMemberSessionSilently(): Promise<boolean> {
  try {
    const storedRt = readMemberStorage(MEMBER_RT_KEY);
    const res = await fetch(`${API_BASE}/member-portal/auth/refresh`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(storedRt ? { refreshToken: storedRt } : {}),
    });
    if (!res.ok) {
      setMemberAccessToken(null);
      setMemberRefreshToken(null);
      return false;
    }
    const json = (await res.json().catch(() => ({}))) as {
      success?: boolean;
      data?: { accessToken?: string; refreshToken?: string };
    };
    if (json.data?.accessToken) {
      setMemberAccessToken(json.data.accessToken);
      if (json.data.refreshToken) {
        setMemberRefreshToken(json.data.refreshToken);
      }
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
  const activeToken = getMemberAccessToken();
  if (!options?.skipAuth && activeToken) {
    headers.Authorization = `Bearer ${activeToken}`;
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
    isCheckedIn?: boolean;
    activeCheckIn?: { id: string; checkInAt: string } | null;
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
          refreshToken?: string;
          member: { id: string; memberCode: string; fullName: string; status: string };
        }
    >("/member-portal/auth/mobile-login", {
      method: "POST",
      body: payload,
      skipAuth: true,
    });
    if (!res.requiresAccountSelection && res.accessToken) {
      setMemberAccessToken(res.accessToken);
      if (res.refreshToken) setMemberRefreshToken(res.refreshToken);
    }
    return res;
  },

  restoreSession: restoreMemberSession,

  async logout() {
    const storedRt = readMemberStorage(MEMBER_RT_KEY);
    await memberRequest("/member-portal/auth/logout", {
      method: "POST",
      body: storedRt ? { refreshToken: storedRt } : {},
      skipAuth: true,
    }).catch(() => undefined);
    setMemberAccessToken(null);
    setMemberRefreshToken(null);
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

  checkIn() {
    return memberRequest<{
      alreadyCheckedIn: boolean;
      record: { id: string; checkInAt: string; status: string };
    }>("/member-portal/attendance/check-in", { method: "POST" });
  },

  checkOut() {
    return memberRequest<{
      id: string;
      checkInAt: string;
      checkOutAt: string;
      durationMinutes: number;
      status: string;
    }>("/member-portal/attendance/check-out", { method: "POST" });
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

  getWorkouts() {
    return memberRequest<MemberWorkoutsResponse>("/member-portal/workouts");
  },

  getDiet() {
    return memberRequest<MemberDietsResponse>("/member-portal/diet");
  },

  recordWorkoutProgress(payload: {
    workoutPlanId: string;
    workoutDayId?: string;
    workoutExerciseId?: string;
    exerciseName: string;
    completed?: boolean;
    actualSets?: number;
    actualRepetitions?: string;
    durationMinutes?: number;
  }) {
    return memberRequest<Record<string, unknown>>("/member-portal/workouts/progress", {
      method: "POST",
      body: payload,
    });
  },
};

export interface MemberWorkoutExerciseItem {
  id: string;
  workoutDayId: string;
  exerciseId: string | null;
  exerciseName: string;
  orderIndex: number;
  sets: number;
  repetitions: string;
  weightKg: number | null;
  restSeconds: number;
  durationMinutes: number | null;
  durationSeconds: number | null;
  instructions: string | null;
  category: string;
  muscleGroup: string;
  focusAreas: string[];
  equipment: string | null;
  difficulty: string;
  animationKey: string | null;
  animationUrl: string | null;
  completedToday: boolean;
  todayProgress: {
    id: string;
    completed: boolean;
    actualSets: number | null;
    actualRepetitions: string | null;
    durationMinutes: number | null;
    loggedAt: string;
  } | null;
}

export interface MemberWorkoutDayItem {
  id: string;
  dayNumber: number;
  dayOfWeek: number | null;
  title: string;
  focusArea: string | null;
  notes: string | null;
  isRestDay: boolean;
  isToday: boolean;
  completedCount: number;
  totalCount: number;
  exercises: MemberWorkoutExerciseItem[];
}

export interface MemberWorkoutsResponse {
  timezone: string;
  todayDate: string;
  todayDayNumber: number;
  assignments: Array<{
    id: string;
    status: string;
    assignedAt: string;
    startDate: string | null;
    endDate: string | null;
    notes: string | null;
    weeklyCompletionPercent: number;
    workoutPlan: {
      id: string;
      name: string;
      description: string | null;
      goal: string;
      level: string;
      daysPerWeek: number;
      durationWeeks: number;
      instructions: string | null;
      trainerName: string | null;
      days: MemberWorkoutDayItem[];
    };
  }>;
  recentHistory: Array<{
    id: string;
    workoutPlanId: string;
    workoutDayId: string | null;
    workoutExerciseId: string | null;
    exerciseName: string;
    completed: boolean;
    actualSets: number | null;
    actualRepetitions: string | null;
    durationMinutes: number | null;
    progressDate: string | null;
    loggedAt: string;
  }>;
}

export interface MemberDietsResponse {
  assignments: Array<{
    id: string;
    status: string;
    assignedAt: string;
    startDate: string;
    endDate: string | null;
    notes: string | null;
    trainerName: string | null;
    dietPlan: {
      id: string;
      name: string;
      description: string | null;
      preference: string;
      goal: string;
      calories: number;
      proteinGrams: number;
      carbsGrams: number;
      fatsGrams: number;
      instructions: string | null;
      disclaimer: string;
      meals: Array<{
        id: string;
        mealName: string;
        mealTiming: string | null;
        orderIndex: number;
        notes: string | null;
        foodItems: Array<{
          id: string;
          foodName: string;
          portionSize: string;
          calories: number;
          proteinGrams: number;
          carbsGrams: number;
          fatsGrams: number;
          notes: string | null;
        }>;
      }>;
    };
  }>;
}
