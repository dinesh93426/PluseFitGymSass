"use client";

import { apiClient, getRefreshToken, setAccessToken, setRefreshToken } from "@/api/client";
import { API_ENDPOINTS } from "@/api/endpoints";

export interface AuthUser {
  id: string;
  organizationId: string;
  fullName: string;
  email: string;
  phone?: string | null;
  roles: string[];
  permissions: string[];
  branchIds: string[];
  allBranchesAccess: boolean;
  emailVerified?: boolean;
  mustChangePassword?: boolean;
}

export interface AuthOrganizationSummary {
  id: string;
  name: string;
  legalName?: string;
  slug?: string;
  email?: string;
  phone?: string;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  gstin?: string | null;
  status?: string;
}

export interface LoginPayload {
  email: string;
  password: string;
}

function normalizeAuthUser(
  rawUser: Partial<AuthUser>,
  rawTop: {
    organization?: AuthOrganizationSummary;
    roles?: string[];
    permissions?: string[];
    branchIds?: string[];
    allBranchesAccess?: boolean;
  }
): AuthUser {
  return {
    id: rawUser.id ?? "",
    organizationId: rawUser.organizationId ?? rawTop.organization?.id ?? "",
    fullName: rawUser.fullName ?? "",
    email: rawUser.email ?? "",
    phone: rawUser.phone ?? null,
    roles: rawUser.roles ?? rawTop.roles ?? [],
    permissions: rawUser.permissions ?? rawTop.permissions ?? [],
    branchIds: rawUser.branchIds ?? rawTop.branchIds ?? [],
    allBranchesAccess: rawUser.allBranchesAccess ?? rawTop.allBranchesAccess ?? false,
    emailVerified: rawUser.emailVerified,
    mustChangePassword: rawUser.mustChangePassword,
  };
}

export const authService = {
  async login(payload: LoginPayload) {
    const res = await apiClient.post<{
      accessToken: string;
      refreshToken?: string;
      expiresIn: string;
      user: Partial<AuthUser>;
      organization?: AuthOrganizationSummary;
      roles?: string[];
      permissions?: string[];
      branchIds?: string[];
      allBranchesAccess?: boolean;
    }>(API_ENDPOINTS.AUTH.LOGIN, payload, { skipAuth: true, timeoutMs: 60000 });
    setAccessToken(res.data.accessToken);
    if (res.data.refreshToken) {
      setRefreshToken(res.data.refreshToken);
    }
    return {
      ...res.data,
      user: normalizeAuthUser(res.data.user, res.data),
    };
  },

  async logout() {
    try {
      const refreshToken = getRefreshToken();
      await apiClient.post(
        API_ENDPOINTS.AUTH.LOGOUT,
        refreshToken ? { refreshToken } : {},
        { skipRefreshRetry: true }
      );
    } finally {
      setAccessToken(null);
      setRefreshToken(null);
    }
  },

  async getMe() {
    const res = await apiClient.get<{
      user: Partial<AuthUser>;
      organization: AuthOrganizationSummary;
      roles?: string[];
      permissions?: string[];
      branchIds?: string[];
      allBranchesAccess?: boolean;
    }>(API_ENDPOINTS.AUTH.ME);
    return {
      ...res.data,
      user: normalizeAuthUser(res.data.user, res.data),
    };
  },

  async forgotPassword(email: string) {
    return apiClient.post(API_ENDPOINTS.AUTH.FORGOT_PASSWORD, { email }, { skipAuth: true });
  },

  async resetPassword(token: string, newPassword: string, confirmPassword: string) {
    return apiClient.post(
      API_ENDPOINTS.AUTH.RESET_PASSWORD,
      { token, newPassword, confirmPassword },
      { skipAuth: true }
    );
  },

  async verifyEmail(token: string) {
    return apiClient.post(API_ENDPOINTS.AUTH.VERIFY_EMAIL, { token }, { skipAuth: true });
  },

  async changePassword(currentPassword: string, newPassword: string, confirmPassword: string) {
    return apiClient.post(API_ENDPOINTS.AUTH.CHANGE_PASSWORD, {
      currentPassword,
      newPassword,
      confirmPassword,
    });
  },
};
