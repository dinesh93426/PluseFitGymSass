"use client";

import { apiClient } from "@/api/client";
import { API_ENDPOINTS } from "@/api/endpoints";
import type { Branch } from "@/types/gym";

export interface BackendBranch {
  id: string;
  organizationId: string;
  code: string;
  name: string;
  city: string;
  address: string;
  phone: string;
  email?: string | null;
  managerName?: string | null;
  openingDate?: string | null;
  status: string;
  capacity?: number | null;
  monthlyRevenueTarget?: number | string | null;
  openHours?: string;
}

type BranchPayload = Omit<Branch, "id" | "gymId" | "activeMembers">;

const BRANCH_STATUS_TO_API: Record<Branch["status"], string> = {
  Active: "ACTIVE",
  Inactive: "INACTIVE",
  Maintenance: "MAINTENANCE",
  "Launching Soon": "LAUNCHING_SOON",
};

function serializeBranchPayload(payload: Partial<BranchPayload>) {
  return {
    ...payload,
    ...(payload.openingDate !== undefined ? { openingDate: payload.openingDate || null } : {}),
    ...(payload.status ? { status: BRANCH_STATUS_TO_API[payload.status] } : {}),
  };
}

export interface BackendOrganization {
  id: string;
  name: string;
  legalName: string;
  slug: string;
  gstin?: string | null;
  email: string;
  phone: string;
  website?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  tagline?: string | null;
  timezone?: string;
  status: string;
  branches?: BackendBranch[];
}

export interface BackendUser {
  id: string;
  fullName: string;
  email: string;
  phone?: string | null;
  status: string;
  allBranchesAccess: boolean;
  lastLoginAt?: string | null;
  updatedAt?: string;
  roles: Array<{ id: string; slug: string; name: string }>;
  branches: Array<{ id: string; code: string; name: string }>;
}

export const organizationsService = {
  async getCurrent() {
    const res = await apiClient.get<BackendOrganization>(API_ENDPOINTS.ORGANIZATIONS.CURRENT);
    return res.data;
  },

  async updateCurrent(payload: Partial<BackendOrganization>) {
    const res = await apiClient.patch<BackendOrganization>(API_ENDPOINTS.ORGANIZATIONS.CURRENT, payload);
    return res.data;
  },

  async getAccessibleBranches() {
    const res = await apiClient.get<{
      allBranchesAccess: boolean;
      branches: BackendBranch[];
    }>(API_ENDPOINTS.BRANCHES.ACCESSIBLE);
    return res.data;
  },

  async listBranches() {
    const res = await apiClient.get<{ branches: BackendBranch[] }>(API_ENDPOINTS.BRANCHES.BASE);
    return res.data.branches;
  },

  async getBranch(id: string) {
    const res = await apiClient.get<BackendBranch>(API_ENDPOINTS.BRANCHES.BY_ID(id));
    return res.data;
  },

  async createBranch(payload: BranchPayload) {
    const res = await apiClient.post<BackendBranch>(
      API_ENDPOINTS.BRANCHES.BASE,
      serializeBranchPayload(payload)
    );
    return res.data;
  },

  async updateBranch(id: string, payload: Partial<BranchPayload>) {
    const res = await apiClient.patch<BackendBranch>(
      API_ENDPOINTS.BRANCHES.BY_ID(id),
      serializeBranchPayload(payload)
    );
    return res.data;
  },

  async assignUserToBranch(branchId: string, userId: string) {
    const res = await apiClient.post<Record<string, unknown>>(
      API_ENDPOINTS.BRANCHES.USERS(branchId),
      { userId }
    );
    return res.data;
  },

  async removeUserFromBranch(branchId: string, userId: string) {
    const res = await apiClient.delete<Record<string, unknown>>(
      API_ENDPOINTS.BRANCHES.REMOVE_USER(branchId, userId)
    );
    return res.data;
  },

  async listUsers() {
    const res = await apiClient.get<{ users: BackendUser[] }>(API_ENDPOINTS.USERS.BASE);
    return res.data.users;
  },

  async createUser(payload: {
    fullName: string;
    email: string;
    phone?: string;
    password: string;
    roleSlugs: string[];
    branchIds?: string[];
    allBranchesAccess?: boolean;
  }) {
    const res = await apiClient.post<BackendUser>(API_ENDPOINTS.USERS.BASE, payload);
    return res.data;
  },

  async updateUser(
    id: string,
    payload: {
      status?: "ACTIVE" | "INACTIVE";
      roleSlugs?: string[];
      branchIds?: string[];
      allBranchesAccess?: boolean;
    }
  ) {
    const res = await apiClient.patch<BackendUser>(API_ENDPOINTS.USERS.BY_ID(id), payload);
    return res.data;
  },

  async setUserPassword(id: string, password: string) {
    const res = await apiClient.patch<{ userId: string; revokedSessions: number }>(
      API_ENDPOINTS.USERS.PASSWORD(id),
      { password }
    );
    return res.data;
  },

  async listRoles() {
    const res = await apiClient.get<{ roles?: unknown[] } | unknown[]>(API_ENDPOINTS.USERS.ROLES);
    return Array.isArray(res.data) ? res.data : res.data.roles ?? [];
  },
};
