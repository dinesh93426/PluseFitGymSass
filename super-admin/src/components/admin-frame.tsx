"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAdminAuth } from "@/auth/admin-auth-provider";
import { AdminShell } from "@/components/admin-shell";

const PUBLIC_ROUTES = ["/login", "/forgot-password", "/reset-password", "/offline"];

function centeredMessage(label: string) {
  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <div className="h-10 w-10 animate-spin rounded-full border-4 border-[#c8eee4] border-t-[#087c78]" />
      <span className="sr-only">{label}</span>
    </div>
  );
}

export function AdminFrame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? "/";
  const router = useRouter();
  const { user, loading } = useAdminAuth();
  const isPublicRoute = PUBLIC_ROUTES.includes(pathname);
  const isPasswordChange = pathname === "/change-password";

  useEffect(() => {
    if (loading) return;
    if (isPublicRoute) {
      if (user && pathname === "/login") {
        router.replace(user.mustChangePassword ? "/change-password" : "/");
      }
      return;
    }
    if (!user) {
      router.replace("/login");
      return;
    }
    if (user.mustChangePassword && !isPasswordChange) {
      router.replace("/change-password");
    }
  }, [isPasswordChange, isPublicRoute, loading, pathname, router, user]);

  if (isPublicRoute) return <>{children}</>;
  if (loading || !user) return centeredMessage("Loading secure FitBoat admin session");
  if (user.mustChangePassword && !isPasswordChange) {
    return centeredMessage("Redirecting to password setup");
  }
  if (isPasswordChange) return <div className="min-h-screen">{children}</div>;
  return <AdminShell>{children}</AdminShell>;
}
