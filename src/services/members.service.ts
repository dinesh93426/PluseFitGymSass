"use client";

import {
  apiClient,
  normalizePaginatedList,
  type PaginatedListData,
} from "@/api/client";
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
    const res = await apiClient.get<PaginatedListData<Record<string, unknown>>>(
      API_ENDPOINTS.MEMBERS.BASE,
      { query: query as Record<string, unknown> }
    );
    return normalizePaginatedList(res);
  },

  async search(query: MemberQueryParams) {
    const res = await apiClient.get<PaginatedListData<Record<string, unknown>>>(
      API_ENDPOINTS.MEMBERS.SEARCH,
      { query: query as Record<string, unknown> }
    );
    return normalizePaginatedList(res);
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

  async addNote(
    id: string,
    payload: { title: string; content: string; category?: "INTERNAL" | "FOLLOW_UP" | "MEMBERSHIP" | "MEDICAL" }
  ) {
    const res = await apiClient.post<Record<string, unknown>>(API_ENDPOINTS.MEMBERS.NOTES(id), {
      ...payload,
      category: payload.category ?? "FOLLOW_UP",
    });
    return res.data;
  },
};
