"use client";

import { apiClient } from "@/api/client";
import { API_ENDPOINTS } from "@/api/endpoints";

export const fitnessService = {
  async getDashboard(branchId?: string) {
    const res = await apiClient.get<Record<string, unknown>>(API_ENDPOINTS.FITNESS.DASHBOARD, {
      query: { branchId },
    });
    return res.data;
  },

  async listExercises(query?: { category?: string; search?: string; page?: number; limit?: number }) {
    const res = await apiClient.get<{
      items?: Array<Record<string, unknown>>;
    } | Array<Record<string, unknown>>>(API_ENDPOINTS.FITNESS.EXERCISES, {
      query: query as Record<string, unknown>,
    });
    return Array.isArray(res.data) ? res.data : res.data.items ?? [];
  },

  async createExercise(payload: Record<string, unknown>) {
    const res = await apiClient.post<Record<string, unknown>>(API_ENDPOINTS.FITNESS.EXERCISES, payload);
    return res.data;
  },

  async listWorkoutPlans(query?: { page?: number; limit?: number }) {
    const res = await apiClient.get<{
      items?: Array<Record<string, unknown>>;
    } | Array<Record<string, unknown>>>(API_ENDPOINTS.FITNESS.WORKOUT_PLANS, {
      query: query as Record<string, unknown>,
    });
    return Array.isArray(res.data) ? res.data : res.data.items ?? [];
  },

  async listWorkoutAssignments() {
    const res = await apiClient.get<Array<Record<string, unknown>>>(API_ENDPOINTS.FITNESS.WORKOUT_ASSIGNMENTS);
    return Array.isArray(res.data) ? res.data : [];
  },

  async createWorkoutPlan(payload: Record<string, unknown>) {
    const res = await apiClient.post<Record<string, unknown>>(API_ENDPOINTS.FITNESS.WORKOUT_PLANS, payload);
    return res.data;
  },

  async updateWorkoutPlan(planId: string, payload: Record<string, unknown>) {
    const res = await apiClient.patch<Record<string, unknown>>(
      API_ENDPOINTS.FITNESS.WORKOUT_PLAN_BY_ID(planId),
      payload
    );
    return res.data;
  },

  async deleteWorkoutPlan(planId: string) {
    const res = await apiClient.delete<Record<string, unknown>>(
      API_ENDPOINTS.FITNESS.WORKOUT_PLAN_BY_ID(planId)
    );
    return res.data;
  },

  async assignWorkoutPlan(planId: string, payload: Record<string, unknown>) {
    const res = await apiClient.post<Record<string, unknown>>(
      API_ENDPOINTS.FITNESS.WORKOUT_PLAN_ASSIGN(planId),
      payload
    );
    return res.data;
  },

  async listDietPlans(query?: { page?: number; limit?: number }) {
    const res = await apiClient.get<{
      items?: Array<Record<string, unknown>>;
    } | Array<Record<string, unknown>>>(API_ENDPOINTS.FITNESS.DIET_PLANS, {
      query: query as Record<string, unknown>,
    });
    return Array.isArray(res.data) ? res.data : res.data.items ?? [];
  },

  async createDietPlan(payload: Record<string, unknown>) {
    const res = await apiClient.post<Record<string, unknown>>(API_ENDPOINTS.FITNESS.DIET_PLANS, payload);
    return res.data;
  },

  async updateDietPlan(planId: string, payload: Record<string, unknown>) {
    const res = await apiClient.patch<Record<string, unknown>>(
      API_ENDPOINTS.FITNESS.DIET_PLAN_BY_ID(planId),
      payload
    );
    return res.data;
  },

  async deleteDietPlan(planId: string) {
    const res = await apiClient.delete<Record<string, unknown>>(
      API_ENDPOINTS.FITNESS.DIET_PLAN_BY_ID(planId)
    );
    return res.data;
  },

  async assignDietPlan(planId: string, payload: Record<string, unknown>) {
    const res = await apiClient.post<Record<string, unknown>>(
      API_ENDPOINTS.FITNESS.DIET_PLAN_ASSIGN(planId),
      payload
    );
    return res.data;
  },

  async listAssessments(query?: { memberId?: string; page?: number; limit?: number }) {
    const res = await apiClient.get<{
      items?: Array<Record<string, unknown>>;
    } | Array<Record<string, unknown>>>(API_ENDPOINTS.FITNESS.ASSESSMENTS, {
      query: query as Record<string, unknown>,
    });
    return Array.isArray(res.data) ? res.data : res.data.items ?? [];
  },

  async createAssessment(payload: Record<string, unknown>) {
    const res = await apiClient.post<Record<string, unknown>>(API_ENDPOINTS.FITNESS.ASSESSMENTS, payload);
    return res.data;
  },
};
