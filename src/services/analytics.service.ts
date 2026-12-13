"use client";

import { apiClient } from "@/api/client";
import { API_ENDPOINTS } from "@/api/endpoints";

export interface AnalyticsQuery {
  branchId?: string;
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  limit?: number;
}

export const analyticsService = {
  async getOverview(query?: AnalyticsQuery) {
    const res = await apiClient.get<Record<string, unknown>>(API_ENDPOINTS.ANALYTICS.OVERVIEW, {
      query: query as Record<string, unknown>,
    });
    return res.data;
  },
  async getRevenue(query?: AnalyticsQuery) {
    const res = await apiClient.get<Record<string, unknown>>(API_ENDPOINTS.ANALYTICS.REVENUE, {
      query: query as Record<string, unknown>,
    });
    return res.data;
  },
  async getMemberships(query?: AnalyticsQuery) {
    const res = await apiClient.get<Record<string, unknown>>(API_ENDPOINTS.ANALYTICS.MEMBERSHIPS, {
      query: query as Record<string, unknown>,
    });
    return res.data;
  },
  async getAttendance(query?: AnalyticsQuery) {
    const res = await apiClient.get<Record<string, unknown>>(API_ENDPOINTS.ANALYTICS.ATTENDANCE, {
      query: query as Record<string, unknown>,
    });
    return res.data;
  },
  async getRetention(query?: AnalyticsQuery) {
    const res = await apiClient.get<Record<string, unknown>>(API_ENDPOINTS.ANALYTICS.RETENTION, {
      query: query as Record<string, unknown>,
    });
    return res.data;
  },
  async getLeads(query?: AnalyticsQuery) {
    const res = await apiClient.get<Record<string, unknown>>(API_ENDPOINTS.ANALYTICS.LEADS, {
      query: query as Record<string, unknown>,
    });
    return res.data;
  },
  async getBranches(query?: AnalyticsQuery) {
    const res = await apiClient.get<Array<Record<string, unknown>>>(API_ENDPOINTS.ANALYTICS.BRANCHES, {
      query: query as Record<string, unknown>,
    });
    return res.data;
  },
  async getTrainers(query?: AnalyticsQuery) {
    const res = await apiClient.get<Array<Record<string, unknown>>>(API_ENDPOINTS.ANALYTICS.TRAINERS, {
      query: query as Record<string, unknown>,
    });
    return res.data;
  },
  async getPayments(query?: AnalyticsQuery) {
    const res = await apiClient.get<Record<string, unknown>>(API_ENDPOINTS.ANALYTICS.PAYMENTS, {
      query: query as Record<string, unknown>,
    });
    return res.data;
  },
  async getAutomations(query?: AnalyticsQuery) {
    const res = await apiClient.get<Record<string, unknown>>(API_ENDPOINTS.ANALYTICS.AUTOMATIONS, {
      query: query as Record<string, unknown>,
    });
    return res.data;
  },
};

export const dashboardService = {
  getOverview: analyticsService.getOverview,
};
