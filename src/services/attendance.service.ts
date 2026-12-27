"use client";

import {
  apiClient,
  normalizePaginatedList,
  type PaginatedListData,
} from "@/api/client";
import { API_ENDPOINTS } from "@/api/endpoints";

export interface AttendanceLastActivityItem {
  id: string;
  memberId: string;
  memberCode: string;
  memberName: string;
  memberPhoto: string | null;
  branchId: string;
  branchName: string;
  method: string;
  status: string;
  checkInTime: string;
  checkOutTime: string | null;
}

export interface AttendanceDashboardData {
  timezone: string;
  todayTotalCheckIns: number;
  currentlyCheckedInMembers: number;
  uniqueMembersVisitedToday: number;
  fingerprintCheckInsToday?: number;
  faceRecognitionCheckInsToday?: number;
  qrCheckInsToday?: number;
  manualCheckInsToday?: number;
  lastAttendanceActivity?: AttendanceLastActivityItem[];
  peakAttendanceHours: Array<{ hour: number; label: string; checkIns: number }>;
  dailyAttendanceTrends: Array<{ date: string; checkIns: number }>;
  weeklyAttendanceTrends: Array<{ weekStart: string; checkIns: number }>;
  monthlyAttendanceTrends: Array<{ month: string; checkIns: number }>;
  branchWiseAttendance: Array<{
    branchId: string;
    branchCode: string;
    branchName: string;
    checkIns: number;
  }>;
}

export interface AttendanceSettingsData {
  gracePeriodDays: number;
  allowExpiredOverride: boolean;
  allowFrozenCheckIn: boolean;
  allowPendingPaymentCheckIn: boolean;
  enforceBranchMatch: boolean;
  requireBranchSpecificQr: boolean;
  autoCheckoutHours: number;
  maxOccupancyPerBranch: number;
  lowAttendanceInactiveDays: number;
  declineDropPctThreshold: number;
  notifyOnCheckIn: boolean;
  notifyOnCheckOut: boolean;
  notifyOnRejectedCheckIn: boolean;
}

export const attendanceService = {
  async list(query?: { branchId?: string; status?: string; method?: string; dateFrom?: string; dateTo?: string; page?: number; limit?: number }) {
    const res = await apiClient.get<PaginatedListData<Record<string, unknown>>>(
      API_ENDPOINTS.ATTENDANCE.BASE,
      { query: query as Record<string, unknown> }
    );
    return normalizePaginatedList(res);
  },

  async getToday(branchId?: string) {
    const res = await apiClient.get<{
      records: Array<Record<string, unknown>>;
      currentlyCheckedIn: number;
    }>(API_ENDPOINTS.ATTENDANCE.TODAY, { query: { branchId } });
    return res.data;
  },

  async getDashboard(query?: { branchId?: string; dateFrom?: string; dateTo?: string }) {
    const res = await apiClient.get<AttendanceDashboardData>(API_ENDPOINTS.ATTENDANCE.DASHBOARD, {
      query,
    });
    return res.data;
  },

  async getSettings() {
    const res = await apiClient.get<AttendanceSettingsData>(API_ENDPOINTS.ATTENDANCE.SETTINGS);
    return res.data;
  },

  async updateSettings(payload: Partial<AttendanceSettingsData>) {
    const res = await apiClient.patch<AttendanceSettingsData>(
      API_ENDPOINTS.ATTENDANCE.SETTINGS,
      payload
    );
    return res.data;
  },

  async getLowAttendance(branchId?: string) {
    const res = await apiClient.get<Array<Record<string, unknown>>>(API_ENDPOINTS.ATTENDANCE.LOW_ATTENDANCE, {
      query: { branchId },
    });
    return res.data;
  },

  async checkIn(payload: {
    memberId: string;
    branchId: string;
    method?:
      | "MANUAL"
      | "MANUAL_DESK"
      | "QR_CODE"
      | "QR_SCAN"
      | "RFID"
      | "BIOMETRIC"
      | "FINGERPRINT"
      | "FACE_RECOGNITION";
    manualReason?: string;
    overrideUsed?: boolean;
    notes?: string;
  }) {
    const res = await apiClient.post<Record<string, unknown>>(API_ENDPOINTS.ATTENDANCE.CHECK_IN, payload);
    return res.data;
  },

  async checkOut(payload: { memberId?: string; attendanceId?: string; branchId?: string }) {
    const res = await apiClient.post<Record<string, unknown>>(API_ENDPOINTS.ATTENDANCE.CHECK_OUT, payload);
    return res.data;
  },

  async generateQr(memberId: string, branchId?: string) {
    const res = await apiClient.post<Record<string, unknown>>(API_ENDPOINTS.ATTENDANCE.QR_GENERATE, {
      memberId,
      branchId,
    });
    return res.data;
  },

  async verifyQr(token: string, branchId: string) {
    const res = await apiClient.post<Record<string, unknown>>(API_ENDPOINTS.ATTENDANCE.QR_VERIFY, {
      token,
      branchId,
    });
    return res.data;
  },
};
