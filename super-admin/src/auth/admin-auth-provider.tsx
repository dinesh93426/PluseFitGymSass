"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { adminRequest, setAdminAccessToken } from "@/lib/api";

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
      const tokenData = await adminRequest<{ accessToken: string }>("/admin/auth/refresh", {
        method: "POST",
        public: true,
        retry: false,
      });
      setAdminAccessToken(tokenData.accessToken);
      const profile = await adminRequest<{ user: PlatformAdminUser }>("/admin/auth/me");
      setUser(profile.user);
    } catch {
      setAdminAccessToken(null);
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
      user: PlatformAdminUser;
    }>("/admin/auth/login", {
      method: "POST",
      public: true,
      retry: false,
      body: { email, password },
    });
    setAdminAccessToken(result.accessToken);
    setUser(result.user);
    return result.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await adminRequest("/admin/auth/logout", { method: "POST", retry: false });
    } finally {
      setAdminAccessToken(null);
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
