"use client";

import { apiClient } from "@/api/client";
import { API_ENDPOINTS } from "@/api/endpoints";

export interface MemberQueryParams {
  branchId?: string;
  status?: string;
  search?: string;
  page?: number;
  limit?: number;
  sortBy?: string;
  sortOrder?: "asc" | "desc";
}

export const membersService = {
  async list(query?: MemberQueryParams) {
    const res = await apiClient.get<{
      items: Array<Record<string, unknown>>;
      pagination: { page: number; limit: number; total: number; totalPages: number };
    }>(API_ENDPOINTS.MEMBERS.BASE, { query: query as Record<string, unknown> });
    return res.data;
  },

  async search(query: MemberQueryParams) {
    const res = await apiClient.get<{
      items: Array<Record<string, unknown>>;
      pagination: { page: number; limit: number; total: number; totalPages: number };
    }>(API_ENDPOINTS.MEMBERS.SEARCH, { query: query as Record<string, unknown> });
    return res.data;
  },

  async getStats(branchId?: string) {
    const res = await apiClient.get<Record<string, unknown>>(API_ENDPOINTS.MEMBERS.STATS, {
      query: { branchId },
    });
    return res.data;
  },

  async getProfile(id: string) {
    const res = await apiClient.get<Record<string, unknown>>(API_ENDPOINTS.MEMBERS.PROFILE(id));
    return res.data;
  },

  async create(payload: Record<string, unknown>) {
    const res = await apiClient.post<Record<string, unknown>>(API_ENDPOINTS.MEMBERS.BASE, payload);
    return res.data;
  },

  async update(id: string, payload: Record<string, unknown>) {
    const res = await apiClient.patch<Record<string, unknown>>(API_ENDPOINTS.MEMBERS.BY_ID(id), payload);
    return res.data;
  },

  async archive(id: string) {
    const res = await apiClient.delete<Record<string, unknown>>(API_ENDPOINTS.MEMBERS.BY_ID(id));
    return res.data;
  },

  async addNote(id: string, note: string, isInternal = true) {
    const res = await apiClient.post<Record<string, unknown>>(API_ENDPOINTS.MEMBERS.NOTES(id), {
      note,
      isInternal,
    });
    return res.data;
  },
};
