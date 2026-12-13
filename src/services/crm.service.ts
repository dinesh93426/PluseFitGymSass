"use client";

import { apiClient } from "@/api/client";
import { API_ENDPOINTS } from "@/api/endpoints";

export const crmService = {
  async listLeads(query?: { branchId?: string; stage?: string; search?: string; page?: number; limit?: number }) {
    const res = await apiClient.get<{
      items: Array<Record<string, unknown>>;
      pagination: { page: number; limit: number; total: number; totalPages: number };
    }>(API_ENDPOINTS.CRM.LEADS, { query: query as Record<string, unknown> });
    return res.data;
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

  async getDashboard(branchId?: string) {
    const res = await apiClient.get<Record<string, unknown>>(API_ENDPOINTS.CRM.DASHBOARD, {
      query: { branchId },
    });
    return res.data;
  },
};
