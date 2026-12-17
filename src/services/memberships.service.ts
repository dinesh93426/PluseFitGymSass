"use client";

import {
  apiClient,
  normalizePaginatedList,
  type PaginatedListData,
} from "@/api/client";
import { API_ENDPOINTS } from "@/api/endpoints";

export interface MembershipPlanWritePayload {
  code?: string;
  name: string;
  description?: string;
  category?: string;
  durationValue?: number;
  durationUnit?: "DAYS" | "MONTHS" | "YEARS";
  basePriceInr?: number;
  registrationFeeInr?: number;
  discountInr?: number;
  taxPct?: number;
  maxAttendancePerDay?: number;
  freezeLimitDays?: number;
  allowedBranchIds?: string[];
  accessScope?: "Single Branch" | "All Branches";
  personalTrainingAccess?: boolean;
  ptSessionsIncluded?: number;
  groupClassAccess?: boolean;
  lockerAccess?: boolean;
  freezeAvailable?: boolean;
  transferAvailable?: boolean;
  isActive?: boolean;
}

export const membershipsService = {
  async listPlans(query?: {
    branchId?: string;
    isActive?: boolean;
  }) {
    const firstPage = await apiClient.get<PaginatedListData<Record<string, unknown>>>(
      API_ENDPOINTS.MEMBERSHIP_PLANS.BASE,
      { query: { page: 1, limit: 100, ...query } }
    );
    const firstPageData = normalizePaginatedList(firstPage);
    const items = [...firstPageData.items];

    for (let page = 2; page <= firstPageData.pagination.totalPages; page += 1) {
      const response = await apiClient.get<PaginatedListData<Record<string, unknown>>>(
        API_ENDPOINTS.MEMBERSHIP_PLANS.BASE,
        { query: { page, limit: 100, ...query } }
      );
      items.push(...normalizePaginatedList(response).items);
    }

    return items;
  },

  async createPlan(payload: MembershipPlanWritePayload) {
    const res = await apiClient.post<Record<string, unknown>>(API_ENDPOINTS.MEMBERSHIP_PLANS.BASE, payload);
    return res.data;
  },

  async updatePlan(id: string, payload: Partial<MembershipPlanWritePayload>) {
    const res = await apiClient.patch<Record<string, unknown>>(API_ENDPOINTS.MEMBERSHIP_PLANS.BY_ID(id), payload);
    return res.data;
  },

  async deletePlan(id: string) {
    const res = await apiClient.delete<Record<string, unknown>>(API_ENDPOINTS.MEMBERSHIP_PLANS.BY_ID(id));
    return res.data;
  },

  async list(query?: { branchId?: string; status?: string; memberId?: string; page?: number; limit?: number }) {
    const res = await apiClient.get<PaginatedListData<Record<string, unknown>>>(
      API_ENDPOINTS.MEMBERSHIPS.BASE,
      { query: query as Record<string, unknown> }
    );
    return normalizePaginatedList(res);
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

  async freeze(id: string, payload: { startDate: string; endDate: string; reason: string }) {
    const res = await apiClient.post<Record<string, unknown>>(API_ENDPOINTS.MEMBERSHIPS.FREEZE(id), payload);
    return res.data;
  },

  async resume(id: string) {
    const res = await apiClient.post<Record<string, unknown>>(API_ENDPOINTS.MEMBERSHIPS.RESUME(id), {});
    return res.data;
  },

  async transfer(id: string, payload: { destinationBranchId: string; transferDate?: string; reason: string }) {
    const res = await apiClient.post<Record<string, unknown>>(API_ENDPOINTS.MEMBERSHIPS.TRANSFER(id), payload);
    return res.data;
  },
};
