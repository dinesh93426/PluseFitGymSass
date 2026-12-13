"use client";

import { apiClient } from "@/api/client";
import { API_ENDPOINTS } from "@/api/endpoints";

export const trainersService = {
  async list(query?: { branchId?: string; search?: string; page?: number; limit?: number }) {
    const res = await apiClient.get<{
      items: Array<Record<string, unknown>>;
      pagination: { page: number; limit: number; total: number; totalPages: number };
    }>(API_ENDPOINTS.TRAINERS.BASE, { query: query as Record<string, unknown> });
    return res.data;
  },

  async create(payload: Record<string, unknown>) {
    const res = await apiClient.post<Record<string, unknown>>(API_ENDPOINTS.TRAINERS.BASE, payload);
    return res.data;
  },

  async assignMember(trainerId: string, payload: { memberId: string; notes?: string }) {
    const res = await apiClient.post<Record<string, unknown>>(
      API_ENDPOINTS.TRAINERS.ASSIGN_MEMBER(trainerId),
      payload
    );
    return res.data;
  },

  async removeMember(trainerId: string, memberId: string) {
    const res = await apiClient.post<Record<string, unknown>>(
      API_ENDPOINTS.TRAINERS.REMOVE_MEMBER(trainerId),
      { memberId }
    );
    return res.data;
  },

  async getSchedule(trainerId: string) {
    const res = await apiClient.get<Record<string, unknown>>(API_ENDPOINTS.TRAINERS.SCHEDULE(trainerId));
    return res.data;
  },

  async getStats(branchId?: string) {
    const res = await apiClient.get<Record<string, unknown>>(API_ENDPOINTS.TRAINERS.STATS, {
      query: { branchId },
    });
    return res.data;
  },
};
