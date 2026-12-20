"use client";

import React, { Suspense, useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { SidebarNav } from "./sidebar-nav";
import { TopNav } from "./top-nav";
import { CommandSearch } from "./command-search";
import { useAuthStore } from "@/store/useAuthStore";
import { useGymStore } from "@/store/useGymStore";
import { AppErrorBoundary } from "@/components/shared/error-boundary";
import { installGlobalFrontendErrorListeners } from "@/lib/monitoring";
import { PwaRuntime } from "@/components/pwa/pwa-controls";
import { NativeRuntimeBridge } from "@/components/native/native-bridge";
import { Button } from "@/components/ui/button";

const PUBLIC_AUTH_ROUTES = [
  "/login",
  "/register",
  "/forgot-password",
  "/reset-password",
  "/verify-email",
  "/privacy",
  "/terms",
  "/pricing",
  "/offline",
];

function AppShellContent({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? "/";
  const router = useRouter();
  const isPublicRoute = PUBLIC_AUTH_ROUTES.some((prefix) => pathname.startsWith(prefix));

  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isBootstrapping = useAuthStore((s) => s.isBootstrapping);
  const hasBootstrapped = useAuthStore((s) => s.hasBootstrapped);
  const bootstrapError = useAuthStore((s) => s.bootstrapError);
  const bootstrapSession = useAuthStore((s) => s.bootstrapSession);
  const canAccessRoute = useAuthStore((s) => s.canAccessRoute);
  const hydrateFromBackend = useGymStore((s) => s.hydrateFromBackend);

  useEffect(() => {
    installGlobalFrontendErrorListeners();
  }, []);

  useEffect(() => {
    if (isPublicRoute) return;
    if (!hasBootstrapped && !isBootstrapping) {
      void bootstrapSession().then((ok) => {
        if (ok) {
          void hydrateFromBackend();
        } else if (ok === false) {
          router.replace("/login");
        }
      });
    } else if (hasBootstrapped && !isAuthenticated && !bootstrapError) {
      router.replace("/login");
    }
  }, [
    isPublicRoute,
    hasBootstrapped,
    bootstrapError,
    isBootstrapping,
    isAuthenticated,
    bootstrapSession,
    hydrateFromBackend,
    router,
  ]);

  if (isPublicRoute) {
    return (
      <>
        <PwaRuntime appName="FitBoat" />
        <NativeRuntimeBridge />
        {children}
      </>
    );
  }

  if (bootstrapError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F4F5E9] p-6">
        <div className="w-full max-w-md space-y-4 rounded-2xl border border-[#E4EAE5] bg-white p-6 text-center shadow-sm">
          <p className="text-sm text-[#84918D]">{bootstrapError}</p>
          <Button
            onClick={() => {
              void bootstrapSession().then((ok) => {
                if (ok) {
                  void hydrateFromBackend();
                } else if (ok === false) {
                  router.replace("/login");
                }
              });
            }}
          >
            Retry session
          </Button>
        </div>
      </div>
    );
  }

  if (!hasBootstrapped || isBootstrapping || !isAuthenticated) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F4F5E9] p-6">
        <div className="w-full max-w-md space-y-4 rounded-2xl border border-[#E4EAE5] bg-white p-6 shadow-sm">
          <div className="h-5 w-40 animate-pulse rounded bg-[#DCECE5]" />
          <div className="h-4 w-full animate-pulse rounded bg-[#EEF2EA]" />
          <div className="h-4 w-2/3 animate-pulse rounded bg-[#EEF2EA]" />
        </div>
      </div>
    );
  }

  const routeAllowed = canAccessRoute(pathname);

  return (
    <div className="app-shell flex min-h-screen w-full bg-[#F4F5E9]">
      <Suspense fallback={<div className="hidden lg:block w-[248px] shrink-0 border-r border-[#E4EAE5] bg-white" />}>
        <SidebarNav />
      </Suspense>
      <div className="flex min-w-0 flex-1 flex-col">
        <Suspense fallback={<div className="h-14 border-b border-[#064943] bg-[#075B55]" />}>
          <TopNav />
        </Suspense>
        <PwaRuntime appName="FitBoat" />
        <NativeRuntimeBridge />
        <main className="app-main flex-1 p-4 lg:p-6">
          <div className="app-page-content mx-auto max-w-[1440px] space-y-6">
            <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-white border border-[#E4EAE5]" />}>
              {routeAllowed ? (
                <AppErrorBoundary>{children}</AppErrorBoundary>
              ) : (
                <div className="rounded-2xl border border-[#E4EAE5] bg-white p-8 text-center shadow-sm">
                  <h2 className="text-lg font-semibold text-[#202C2B]">Access Restricted</h2>
                  <p className="mt-1 text-sm text-[#84918D]">
                    Your current role does not have permission to view this module.
                  </p>
                </div>
              )}
            </Suspense>
          </div>
        </main>
      </div>
      <CommandSearch />
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#F4F5E9]" />}>
      <AppShellContent>{children}</AppShellContent>
    </Suspense>
  );
}
