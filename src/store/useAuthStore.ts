"use client";

import { create } from "zustand";
import {
  ApiClientError,
  getAccessToken,
  refreshAccessTokenSingleFlight,
  setAccessToken,
  setRefreshToken,
  setUnauthorizedHandler,
} from "@/api/client";

function isJwtFresh(token: string | null, bufferMs = 30_000): boolean {
  if (!token) return false;
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return false;
    const payloadJson = atob(parts[1]!.replace(/-/g, "+").replace(/_/g, "/"));
    const payload = JSON.parse(payloadJson) as { exp?: number };
    return typeof payload.exp === "number" && payload.exp * 1000 > Date.now() + bufferMs;
  } catch {
    return false;
  }
}
import {
  AuthOrganizationSummary,
  authService,
  AuthUser,
  LoginPayload,
} from "@/services/auth.service";
import { BackendBranch, organizationsService } from "@/services/organizations.service";

const ROUTE_PERMISSION_MAP: Record<string, string[]> = {
  "/": [],
  "/analytics": ["analytics.view", "billing.reports", "crm.analytics", "ai.insights.view"],
  "/members": ["members.view"],
  "/members/new": ["members.manage"],
  "/memberships": ["memberships.view"],
  "/attendance": ["attendance.view", "attendance.checkin", "attendance.analytics"],
  "/classes": ["classes.view", "classes.manage", "classes.book"],
  "/crm": ["leads.view", "crm.analytics"],
  "/payments": ["payments.view", "payments.manage"],
  "/invoices": ["invoices.view", "invoices.manage"],
  "/expenses": ["billing.reports", "organizations.view"],
  "/whatsapp": ["whatsapp.view", "whatsapp.manage", "automations.view"],
  "/campaigns": ["whatsapp.view", "automations.view"],
  "/notifications": [],
  "/trainers": ["trainers.view", "trainers.manage"],
  "/staff": ["staff.view", "staff.manage"],
  "/payroll": ["staff.salary.view", "staff.manage"],
  "/fitness/workouts": ["fitness.view", "fitness.manage"],
  "/fitness/exercises": ["fitness.view", "fitness.manage"],
  "/fitness/diets": ["fitness.view", "fitness.manage"],
  "/ai/assistant": ["ai.chat"],
  "/ai/retention": ["ai.insights.view"],
  "/ai/forecasting": ["ai.forecasts.view", "ai.insights.view"],
  "/ai/leakage": ["ai.insights.view", "ai.recommendations.view"],
  "/settings/profile": ["organizations.view", "organizations.manage"],
  "/settings/branches": ["branches.view", "branches.manage"],
  "/settings/users": ["users.view", "users.manage"],
  "/settings/integrations": ["whatsapp.manage", "organizations.manage"],
  "/settings/system-status": ["organizations.view", "organizations.manage"],
  "/settings/billing": ["organizations.manage"],
  "/onboarding": ["organizations.manage", "organizations.view"],
  "/imports": ["members.manage", "members.view"],
  "/support": [],
  "/privacy": [],
  "/terms": [],
};

interface AuthState {
  user: AuthUser | null;
  organization: AuthOrganizationSummary | null;
  branches: BackendBranch[];
  selectedBranchId: string; // "all" or branch UUID
  isAuthenticated: boolean;
  isBootstrapping: boolean;
  hasBootstrapped: boolean;
  authError: string | null;
  bootstrapError: string | null;

  bootstrapSession: () => Promise<boolean | null>;
  login: (payload: LoginPayload) => Promise<void>;
  logout: () => Promise<void>;
  setSelectedBranchId: (branchId: string) => void;
  upsertBranch: (branch: BackendBranch) => void;
  refreshBranches: () => Promise<void>;
  hasPermission: (permission: string) => boolean;
  hasAnyPermission: (...permissions: string[]) => boolean;
  canAccessRoute: (href: string) => boolean;
  clearSession: () => void;
}

export const useAuthStore = create<AuthState>((set, get) => {
  setUnauthorizedHandler(() => {
    set({
      user: null,
      organization: null,
      branches: [],
      isAuthenticated: false,
      authError: "Your session has expired. Please sign in again.",
      bootstrapError: null,
    });
  });

  return {
    user: null,
    organization: null,
    branches: [],
    selectedBranchId: "all",
    isAuthenticated: false,
    isBootstrapping: false,
    hasBootstrapped: false,
    authError: null,
    bootstrapError: null,

    clearSession: () => {
      setAccessToken(null);
      setRefreshToken(null);
      set({
        user: null,
        organization: null,
        branches: [],
        selectedBranchId: "all",
        isAuthenticated: false,
        bootstrapError: null,
      });
    },

    bootstrapSession: async () => {
      const state = get();
      if (state.isBootstrapping) return state.isAuthenticated;
      if (state.hasBootstrapped && state.isAuthenticated) return true;

      set({ isBootstrapping: true, authError: null, bootstrapError: null });
      try {
        const storedAccess = getAccessToken();
        const token = isJwtFresh(storedAccess)
          ? storedAccess
          : await refreshAccessTokenSingleFlight();
        if (!token) {
          set({
            user: null,
            organization: null,
            branches: [],
            isAuthenticated: false,
            isBootstrapping: false,
            hasBootstrapped: true,
            bootstrapError: null,
          });
          return false;
        }

        const [meData, branchData] = await Promise.all([
          authService.getMe(),
          organizationsService.getAccessibleBranches(),
        ]);

        const defaultBranch =
          branchData.allBranchesAccess || branchData.branches.length !== 1
            ? "all"
            : branchData.branches[0]!.id;

        set({
          user: meData.user,
          organization: meData.organization,
          branches: branchData.branches,
          selectedBranchId: defaultBranch,
          isAuthenticated: true,
          isBootstrapping: false,
          hasBootstrapped: true,
          bootstrapError: null,
        });
        return true;
      } catch (error) {
        if (
          error instanceof ApiClientError &&
          (error.status === 0 || error.status === 408 || error.status >= 500)
        ) {
          set({
            isBootstrapping: false,
            hasBootstrapped: true,
            bootstrapError: "Could not restore your session because the server is temporarily unavailable.",
          });
          return null;
        }
        setAccessToken(null);
        set({
          user: null,
          organization: null,
          branches: [],
          isAuthenticated: false,
          isBootstrapping: false,
          hasBootstrapped: true,
          bootstrapError: null,
        });
        return false;
      }
    },

    login: async (payload) => {
      set({ authError: null });
      const res = await authService.login(payload);
      const [meData, branchData] = await Promise.all([
        authService.getMe(),
        organizationsService.getAccessibleBranches(),
      ]);

      const defaultBranch =
        branchData.allBranchesAccess || branchData.branches.length !== 1
          ? "all"
          : branchData.branches[0]!.id;

      set({
        user: meData.user ?? res.user,
        organization: meData.organization ?? res.organization ?? null,
        branches: branchData.branches,
        selectedBranchId: defaultBranch,
        isAuthenticated: true,
        hasBootstrapped: true,
        authError: null,
        bootstrapError: null,
      });
    },

    logout: async () => {
      await authService.logout();
      set({
        user: null,
        organization: null,
        branches: [],
        selectedBranchId: "all",
        isAuthenticated: false,
        authError: null,
        bootstrapError: null,
      });
    },

    setSelectedBranchId: (branchId) => {
      set({ selectedBranchId: branchId });
    },

    upsertBranch: (branch) =>
      set((state) => ({
        branches: state.branches.some((item) => item.id === branch.id)
          ? state.branches.map((item) => (item.id === branch.id ? branch : item))
          : [...state.branches, branch],
      })),

    refreshBranches: async () => {
      const branchData = await organizationsService.getAccessibleBranches();
      set({ branches: branchData.branches });
    },

    hasPermission: (permission) => {
      const user = get().user;
      if (!user) return false;
      const roles = user.roles ?? [];
      const perms = user.permissions ?? [];
      if (roles.includes("GYM_OWNER")) return true;
      return perms.includes(permission);
    },

    hasAnyPermission: (...permissions) => {
      if (permissions.length === 0) return true;
      const user = get().user;
      if (!user) return false;
      const roles = user.roles ?? [];
      const perms = user.permissions ?? [];
      if (roles.includes("GYM_OWNER")) return true;
      return permissions.some((p) => perms.includes(p));
    },

    canAccessRoute: (href) => {
      const user = get().user;
      if (!user) return false;
      const roles = user.roles ?? [];
      const perms = user.permissions ?? [];
      if (roles.includes("GYM_OWNER") || roles.includes("SUPER_ADMIN")) return true;
      if (href === "/settings/users" || href.startsWith("/settings/users/")) {
        return false;
      }
      const required = ROUTE_PERMISSION_MAP[href];
      if (!required || required.length === 0) return true;
      return required.some((p) => perms.includes(p));
    },
  };
});
