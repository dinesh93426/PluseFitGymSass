"use client";

import {
  apiClient,
  normalizePaginatedList,
  type PaginatedListData,
} from "@/api/client";
import { API_ENDPOINTS } from "@/api/endpoints";

export const crmService = {
  async listLeads(query?: { branchId?: string; stage?: string; search?: string; page?: number; limit?: number }) {
    const res = await apiClient.get<PaginatedListData<Record<string, unknown>>>(
      API_ENDPOINTS.CRM.LEADS,
      { query: query as Record<string, unknown> }
    );
    return normalizePaginatedList(res);
  },

  async getLead(id: string) {
    const res = await apiClient.get<Record<string, unknown>>(API_ENDPOINTS.CRM.LEAD_BY_ID(id));
    return res.data;
  },

  async createLead(payload: Record<string, unknown>) {
    const res = await apiClient.post<Record<string, unknown>>(API_ENDPOINTS.CRM.LEADS, payload);
    return res.data;
  },

  async updateLead(id: string, payload: Record<string, unknown>) {
    const res = await apiClient.patch<Record<string, unknown>>(API_ENDPOINTS.CRM.LEAD_BY_ID(id), payload);
    return res.data;
  },

  async assignLead(id: string, staffUserId: string) {
    const res = await apiClient.post<Record<string, unknown>>(API_ENDPOINTS.CRM.LEAD_ASSIGN(id), {
      staffUserId,
    });
    return res.data;
  },

  async convertLead(id: string, payload: Record<string, unknown>) {
    const res = await apiClient.post<Record<string, unknown>>(API_ENDPOINTS.CRM.LEAD_CONVERT(id), payload);
    return res.data;
  },

  async scheduleFollowUp(leadId: string, payload: Record<string, unknown>) {
    const res = await apiClient.post<Record<string, unknown>>(
      API_ENDPOINTS.CRM.LEAD_FOLLOW_UPS(leadId),
      payload
    );
    return res.data;
  },

  async completeFollowUp(id: string, outcome?: string) {
    const res = await apiClient.post<Record<string, unknown>>(
      API_ENDPOINTS.CRM.FOLLOW_UP_COMPLETE(id),
      { outcome }
    );
    return res.data;
  },

  async bookTrial(leadId: string, payload: Record<string, unknown>) {
    const res = await apiClient.post<Record<string, unknown>>(
      API_ENDPOINTS.CRM.LEAD_TRIALS(leadId),
      payload
    );
    return res.data;
  },

  async archiveLead(id: string) {
    const res = await apiClient.post<Record<string, unknown>>(API_ENDPOINTS.CRM.LEAD_ARCHIVE(id), {});
    return res.data;
  },

  async listFollowUpsByWindow(
    bucket: "today" | "upcoming" | "overdue",
    query?: { branchId?: string; page?: number; limit?: number }
  ) {
    const endpoint =
      bucket === "today"
        ? API_ENDPOINTS.CRM.FOLLOW_UPS_TODAY
        : bucket === "overdue"
          ? API_ENDPOINTS.CRM.FOLLOW_UPS_OVERDUE
          : API_ENDPOINTS.CRM.FOLLOW_UPS_UPCOMING;
    const res = await apiClient.get<PaginatedListData<Record<string, unknown>>>(endpoint, {
      query: query as Record<string, unknown>,
    });
    return normalizePaginatedList(res);
  },

  async getDashboard(params?: string | { branchId?: string; dateFrom?: string; dateTo?: string }) {
    const query =
      typeof params === "string"
        ? { branchId: params }
        : params;
    const res = await apiClient.get<Record<string, unknown>>(API_ENDPOINTS.CRM.DASHBOARD, {
      query: query as Record<string, unknown>,
    });
    return res.data;
  },
};
