"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { adminRequest, getAdminAccessToken, getAdminRefreshToken, setAdminAccessToken, setAdminRefreshToken } from "@/lib/api";

function isAdminJwtFresh(token: string | null, bufferMs = 30_000): boolean {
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
      const existingAt = getAdminAccessToken();
      if (!isAdminJwtFresh(existingAt)) {
        const storedRt = getAdminRefreshToken();
        const tokenData = await adminRequest<{ accessToken: string; refreshToken?: string }>("/admin/auth/refresh", {
          method: "POST",
          public: true,
          retry: false,
          body: storedRt ? { refreshToken: storedRt } : {},
        });
        setAdminAccessToken(tokenData.accessToken);
        if (tokenData.refreshToken) setAdminRefreshToken(tokenData.refreshToken);
      }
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
