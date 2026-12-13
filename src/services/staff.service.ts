"use client";

import { apiClient } from "@/api/client";
import { API_ENDPOINTS } from "@/api/endpoints";

export const staffService = {
  async list(query?: { branchId?: string; department?: string; search?: string; page?: number; limit?: number }) {
    const res = await apiClient.get<{
      items: Array<Record<string, unknown>>;
      pagination: { page: number; limit: number; total: number; totalPages: number };
    }>(API_ENDPOINTS.STAFF.BASE, { query: query as Record<string, unknown> });
    return res.data;
  },

  async create(payload: Record<string, unknown>) {
    const res = await apiClient.post<Record<string, unknown>>(API_ENDPOINTS.STAFF.BASE, payload);
    return res.data;
  },

  async update(id: string, payload: Record<string, unknown>) {
    const res = await apiClient.patch<Record<string, unknown>>(API_ENDPOINTS.STAFF.BY_ID(id), payload);
    return res.data;
  },

  async activate(id: string) {
    const res = await apiClient.post<Record<string, unknown>>(API_ENDPOINTS.STAFF.ACTIVATE(id), {});
    return res.data;
  },

  async deactivate(id: string, reason?: string) {
    const res = await apiClient.post<Record<string, unknown>>(API_ENDPOINTS.STAFF.DEACTIVATE(id), {
      reason,
    });
    return res.data;
  },

  async getDashboard(branchId?: string) {
    const res = await apiClient.get<Record<string, unknown>>(API_ENDPOINTS.STAFF.DASHBOARD, {
      query: { branchId },
    });
    return res.data;
  },
};
