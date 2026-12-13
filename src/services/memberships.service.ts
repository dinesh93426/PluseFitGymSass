"use client";

import { apiClient } from "@/api/client";
import { API_ENDPOINTS } from "@/api/endpoints";

export const membershipsService = {
  async listPlans(query?: { branchId?: string; isActive?: boolean }) {
    const res = await apiClient.get<{ items?: Array<Record<string, unknown>> } | Array<Record<string, unknown>>>(
      API_ENDPOINTS.MEMBERSHIP_PLANS.BASE,
      { query: query as Record<string, unknown> }
    );
    return Array.isArray(res.data) ? res.data : res.data.items ?? [];
  },

  async createPlan(payload: Record<string, unknown>) {
    const res = await apiClient.post<Record<string, unknown>>(API_ENDPOINTS.MEMBERSHIP_PLANS.BASE, payload);
    return res.data;
  },

  async updatePlan(id: string, payload: Record<string, unknown>) {
    const res = await apiClient.patch<Record<string, unknown>>(API_ENDPOINTS.MEMBERSHIP_PLANS.BY_ID(id), payload);
    return res.data;
  },

  async list(query?: { branchId?: string; status?: string; memberId?: string; page?: number; limit?: number }) {
    const res = await apiClient.get<{
      items: Array<Record<string, unknown>>;
      pagination: { page: number; limit: number; total: number; totalPages: number };
    }>(API_ENDPOINTS.MEMBERSHIPS.BASE, { query: query as Record<string, unknown> });
    return res.data;
  },

  async getStats(branchId?: string) {
    const res = await apiClient.get<Record<string, unknown>>(API_ENDPOINTS.MEMBERSHIPS.STATS, {
      query: { branchId },
    });
    return res.data;
  },

  async getExpiring(query?: { branchId?: string; days?: number }) {
    const res = await apiClient.get<{ items?: Array<Record<string, unknown>> } | Array<Record<string, unknown>>>(
      API_ENDPOINTS.MEMBERSHIPS.EXPIRING,
      { query: query as Record<string, unknown> }
    );
    return Array.isArray(res.data) ? res.data : res.data.items ?? [];
  },

  async assign(payload: Record<string, unknown>) {
    const res = await apiClient.post<Record<string, unknown>>(API_ENDPOINTS.MEMBERSHIPS.BASE, payload);
    return res.data;
  },

  async renew(id: string, payload: Record<string, unknown>) {
    const res = await apiClient.post<Record<string, unknown>>(API_ENDPOINTS.MEMBERSHIPS.RENEW(id), payload);
    return res.data;
  },

  async freeze(id: string, payload: { startDate?: string; days: number; reason?: string }) {
    const res = await apiClient.post<Record<string, unknown>>(API_ENDPOINTS.MEMBERSHIPS.FREEZE(id), payload);
    return res.data;
  },

  async resume(id: string) {
    const res = await apiClient.post<Record<string, unknown>>(API_ENDPOINTS.MEMBERSHIPS.RESUME(id), {});
    return res.data;
  },

  async transfer(id: string, payload: { toBranchId: string; reason?: string }) {
    const res = await apiClient.post<Record<string, unknown>>(API_ENDPOINTS.MEMBERSHIPS.TRANSFER(id), payload);
    return res.data;
  },
};
