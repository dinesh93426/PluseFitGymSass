"use client";

import { apiClient } from "@/api/client";
import { API_ENDPOINTS } from "@/api/endpoints";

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
  status: string;
  capacity?: number | null;
  monthlyRevenueTarget?: number | string | null;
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

  async createBranch(payload: {
    code: string;
    name: string;
    city: string;
    address: string;
    phone: string;
    email?: string;
    managerName?: string;
    capacity?: number;
  }) {
    const res = await apiClient.post<BackendBranch>(API_ENDPOINTS.BRANCHES.BASE, payload);
    return res.data;
  },

  async listUsers() {
    const res = await apiClient.get<{ items?: unknown[]; users?: unknown[] }>(API_ENDPOINTS.USERS.BASE);
    return res.data.items ?? res.data.users ?? [];
  },

  async createUser(payload: {
    fullName: string;
    email: string;
    password: string;
    roleSlugs: string[];
    branchIds?: string[];
    allBranchesAccess?: boolean;
  }) {
    const res = await apiClient.post(API_ENDPOINTS.USERS.BASE, payload);
    return res.data;
  },

  async listRoles() {
    const res = await apiClient.get<{ roles?: unknown[] } | unknown[]>(API_ENDPOINTS.USERS.ROLES);
    return Array.isArray(res.data) ? res.data : res.data.roles ?? [];
  },
};
