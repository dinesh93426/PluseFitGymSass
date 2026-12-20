"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { adminRequest, getAdminRefreshToken, setAdminAccessToken, setAdminRefreshToken } from "@/lib/api";

export type AdminRole =
  | "SUPER_ADMIN"
  | "OPERATIONS_ADMIN"
  | "BILLING_ADMIN"
  | "SUPPORT_ADMIN"
  | "VIEWER";

export interface PlatformAdminUser {
  id: string;
  fullName: string;
  email: string;
  role: AdminRole;
  sessionId: string;
  mustChangePassword: boolean;
}

interface AdminAuthContextValue {
  user: PlatformAdminUser | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<PlatformAdminUser>;
  logout: () => Promise<void>;
  request: typeof adminRequest;
}

const AdminAuthContext = createContext<AdminAuthContextValue | null>(null);

export function AdminAuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<PlatformAdminUser | null>(null);
  const [loading, setLoading] = useState(true);

  const loadSession = useCallback(async () => {
    try {
      const storedRt = getAdminRefreshToken();
      const tokenData = await adminRequest<{ accessToken: string; refreshToken?: string }>("/admin/auth/refresh", {
        method: "POST",
        public: true,
        retry: false,
        body: storedRt ? { refreshToken: storedRt } : {},
      });
      setAdminAccessToken(tokenData.accessToken);
      if (tokenData.refreshToken) setAdminRefreshToken(tokenData.refreshToken);
      const profile = await adminRequest<{ user: PlatformAdminUser }>("/admin/auth/me");
      setUser(profile.user);
    } catch {
      setAdminAccessToken(null);
      setAdminRefreshToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void loadSession(), 0);
    return () => window.clearTimeout(timer);
  }, [loadSession]);

  const login = useCallback(async (email: string, password: string) => {
    const result = await adminRequest<{
      accessToken: string;
      refreshToken?: string;
      user: PlatformAdminUser;
    }>("/admin/auth/login", {
      method: "POST",
      public: true,
      retry: false,
      body: { email, password },
    });
    setAdminAccessToken(result.accessToken);
    if (result.refreshToken) setAdminRefreshToken(result.refreshToken);
    setUser(result.user);
    return result.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      const storedRt = getAdminRefreshToken();
      await adminRequest("/admin/auth/logout", {
        method: "POST",
        retry: false,
        body: storedRt ? { refreshToken: storedRt } : {},
      });
    } finally {
      setAdminAccessToken(null);
      setAdminRefreshToken(null);
      setUser(null);
    }
  }, []);

  const value = useMemo(
    () => ({ user, loading, login, logout, request: adminRequest }),
    [user, loading, login, logout]
  );
  return <AdminAuthContext.Provider value={value}>{children}</AdminAuthContext.Provider>;
}

export function useAdminAuth() {
  const context = useContext(AdminAuthContext);
  if (!context) throw new Error("useAdminAuth must be used within AdminAuthProvider");
  return context;
}
