"use client";

import { apiClient } from "@/api/client";
import { API_ENDPOINTS } from "@/api/endpoints";

export const attendanceService = {
  async list(query?: { branchId?: string; status?: string; method?: string; dateFrom?: string; dateTo?: string; page?: number; limit?: number }) {
    const res = await apiClient.get<{
      items: Array<Record<string, unknown>>;
      pagination: { page: number; limit: number; total: number; totalPages: number };
    }>(API_ENDPOINTS.ATTENDANCE.BASE, { query: query as Record<string, unknown> });
    return res.data;
  },

  async getToday(branchId?: string) {
    const res = await apiClient.get<{
      checkedIn?: Array<Record<string, unknown>>;
      items?: Array<Record<string, unknown>>;
    }>(API_ENDPOINTS.ATTENDANCE.TODAY, { query: { branchId } });
    return res.data;
  },

  async getDashboard(branchId?: string) {
    const res = await apiClient.get<Record<string, unknown>>(API_ENDPOINTS.ATTENDANCE.DASHBOARD, {
      query: { branchId },
    });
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
    method?: string;
    manualReason?: string;
    overrideRestriction?: boolean;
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
