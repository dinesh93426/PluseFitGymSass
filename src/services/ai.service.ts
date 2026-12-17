"use client";

import { apiClient } from "@/api/client";
import { API_ENDPOINTS } from "@/api/endpoints";

export interface AiBusinessHealthData {
  overallScore: number;
  categoryScores: Record<string, number>;
  strongAreas: string[];
  weakAreas: string[];
  risks: string[];
  recommendedActions: string[];
  methodology: string;
}

export interface AiChurnSummaryData {
  totalMembersEvaluated: number;
  highRiskCount: number;
  mediumRiskCount: number;
  lowRiskCount: number;
  estimatedRevenueAtRiskInr: number;
  disclaimer: string;
}

export interface AiRevenueForecastData {
  forecastPeriod: string;
  historicalRevenueInr: number;
  forecastedRevenueInr: number;
  expectedGrowthPct: number;
  confidenceLowInr: number;
  confidenceHighInr: number;
  monthlyHistory: Array<{ month: string; revenueInr: number }>;
  monthlyProjections: Array<{
    forecastPeriod: string;
    forecastedRevenueInr: number;
    confidenceLowInr: number;
    confidenceHighInr: number;
  }>;
  contributingFactors: string[];
  limitations: string;
  isEstimateOnly: boolean;
}

export interface AiRenewalInsight {
  memberId: string;
  memberCode: string;
  memberName: string;
  membershipPlanName: string;
  membershipExpiry: string | null;
  daysToExpiry: number | null;
  renewalRiskCategory: string;
  reasons: string[];
  suggestedFollowUpTiming: string;
  recommendedRetentionAction: string;
  disclaimer: string;
}

export interface AiRecommendationRecord extends Record<string, unknown> {
  id: string;
  title: string;
  description: string;
  priority: "URGENT" | "HIGH" | "MEDIUM" | "LOW";
  suggestedAction: string;
  status: "OPEN" | "IN_PROGRESS" | "COMPLETED" | "DISMISSED";
}

export interface AiDailySummaryData {
  alerts: string[];
  revenueCollectedTodayInr: number;
  newMembersToday: number;
  newLeadsToday: number;
  attendanceToday: number;
  upcomingMembershipExpiries7d: number;
  outstandingPaymentsInr: number;
  highRiskMembersCount: number;
  pendingFollowUpsToday: number;
}

export const aiService = {
  async chat(payload: { message: string; conversationId?: string; branchId?: string }) {
    const res = await apiClient.post<{
      conversationId: string;
      userMessageId: string;
      assistantMessageId: string;
      reply: string;
      model: string;
      usage: { promptTokens: number; completionTokens: number; totalTokens: number };
      supportingMetrics: Record<string, unknown>;
    }>(API_ENDPOINTS.AI.CHAT, payload, { timeoutMs: 45000 });
    return res.data;
  },

  async listConversations(page = 1, limit = 20) {
    const res = await apiClient.get<{
      items: Array<Record<string, unknown>>;
      pagination: { page: number; limit: number; total: number; totalPages: number };
    }>(API_ENDPOINTS.AI.CHAT_HISTORY, { query: { page, limit } });
    return res.data;
  },

  async getConversation(conversationId: string) {
    const res = await apiClient.get<Record<string, unknown>>(API_ENDPOINTS.AI.CHAT_BY_ID(conversationId));
    return res.data;
  },

  async deleteConversation(conversationId: string) {
    const res = await apiClient.delete<Record<string, unknown>>(API_ENDPOINTS.AI.CHAT_BY_ID(conversationId));
    return res.data;
  },

  async getChurnRisk(query?: { branchId?: string; page?: number; limit?: number }) {
    const res = await apiClient.get<{
      items: Array<Record<string, unknown>>;
      pagination: { page: number; limit: number; total: number; totalPages: number };
    }>(API_ENDPOINTS.AI.CHURN_RISK, { query: query as Record<string, unknown> });
    return res.data;
  },

  async getChurnSummary(branchId?: string) {
    const res = await apiClient.get<AiChurnSummaryData>(API_ENDPOINTS.AI.CHURN_SUMMARY, {
      query: { branchId },
    });
    return res.data;
  },

  async getRenewalInsights(query?: { branchId?: string; page?: number; limit?: number }) {
    const res = await apiClient.get<{
      items: AiRenewalInsight[];
      pagination: { page: number; limit: number; total: number; totalPages: number };
    }>(API_ENDPOINTS.AI.RENEWAL_INSIGHTS, { query: query as Record<string, unknown> });
    return res.data;
  },

  async getRevenueForecast(branchId?: string) {
    const res = await apiClient.get<Record<string, unknown>>(API_ENDPOINTS.AI.REVENUE_FORECAST, {
      query: { branchId },
    });
    return res.data;
  },

  async getMonthlyRevenueForecast(branchId?: string) {
    const res = await apiClient.get<AiRevenueForecastData>(API_ENDPOINTS.AI.REVENUE_FORECAST_MONTHLY, {
      query: { branchId },
    });
    return res.data;
  },

  async getBranchRevenueForecastComparison() {
    const res = await apiClient.get<Array<Record<string, unknown>>>(API_ENDPOINTS.AI.REVENUE_FORECAST_BRANCHES);
    return res.data;
  },

  async getLeadInsights(query?: { branchId?: string; page?: number; limit?: number }) {
    const res = await apiClient.get<{
      items: Array<Record<string, unknown>>;
      pagination: { page: number; limit: number; total: number; totalPages: number };
    }>(API_ENDPOINTS.AI.LEAD_INSIGHTS, { query: query as Record<string, unknown> });
    return res.data;
  },

  async getBusinessHealth(branchId?: string) {
    const res = await apiClient.get<AiBusinessHealthData>(API_ENDPOINTS.AI.BUSINESS_HEALTH, {
      query: { branchId },
    });
    return res.data;
  },

  async getDailySummary(branchId?: string) {
    const res = await apiClient.get<AiDailySummaryData>(API_ENDPOINTS.AI.DAILY_SUMMARY, {
      query: { branchId },
    });
    return res.data;
  },

  async getRecommendations(query?: { branchId?: string; status?: string; page?: number; limit?: number }) {
    const res = await apiClient.get<{
      items: AiRecommendationRecord[];
      pagination: { page: number; limit: number; total: number; totalPages: number };
    }>(API_ENDPOINTS.AI.RECOMMENDATIONS, { query: query as Record<string, unknown> });
    return res.data;
  },

  async completeRecommendation(id: string) {
    const res = await apiClient.post<Record<string, unknown>>(API_ENDPOINTS.AI.RECOMMENDATION_COMPLETE(id), {});
    return res.data;
  },

  async dismissRecommendation(id: string) {
    const res = await apiClient.post<Record<string, unknown>>(API_ENDPOINTS.AI.RECOMMENDATION_DISMISS(id), {});
    return res.data;
  },
};
